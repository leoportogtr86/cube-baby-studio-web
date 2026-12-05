// Browser-only audio graph. Deliberately independent of MIDI and device presets.
export const NAM_MAX_BYTES = 20 * 1024 * 1024;
export function readNAM(text) {
  if (new TextEncoder().encode(text).length > NAM_MAX_BYTES) throw new Error('O modelo excede 20 MB.');
  let model;
  try { model = JSON.parse(text); } catch { throw new Error('O arquivo .nam não contém JSON válido.'); }
  if (!model || Array.isArray(model) || typeof model.architecture !== 'string' || !model.architecture || !model.config || typeof model.config !== 'object' || Array.isArray(model.config)) throw new Error('Estrutura de modelo NAM inválida.');
  const pending = [{ value: model, depth: 0 }]; let count = 0;
  while (pending.length) {
    const { value, depth } = pending.pop();
    if (++count > 2_000_000 || depth > 64) throw new Error('O modelo excede os limites de estrutura.');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('O modelo contém números não finitos.');
    if (value && typeof value === 'object') for (const item of Object.values(value)) pending.push({ value: item, depth: depth + 1 });
  }
  const sampleRate = Number.isFinite(model.sample_rate) && model.sample_rate >= 8000 && model.sample_rate <= 192000 ? model.sample_rate : 48000;
  return { text, architecture: model.architecture, sampleRate };
}
export function dbGain(value, minimum, maximum) {
  if (!Number.isFinite(value) || value < minimum || value > maximum) throw new Error('Ganho fora da faixa.');
  return 10 ** (value / 20);
}
const cancelled = () => Object.assign(new Error('Operação de áudio cancelada.'), { name: 'AbortError' });
function operation(promise, signal, milliseconds = 12000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return; settled = true;
      clearTimeout(timer); signal.removeEventListener('abort', abort); callback(value);
    };
    const abort = () => finish(reject, cancelled());
    const timer = setTimeout(() => finish(reject, new Error('O motor de áudio não respondeu a tempo. Pare e tente iniciar novamente.')), milliseconds);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    Promise.resolve(promise).then(value => finish(resolve, value), error => finish(reject, error));
  });
}
export class NamAudioSession {
  #run = null; #message = ''; #onChange; #createContext; #loadEngine; #media;
  constructor({ onChange = () => {}, createContext = options => new AudioContext(options), loadEngine = () => import('../assets/nam/index.js'), mediaDevices = globalThis.navigator?.mediaDevices } = {}) {
    this.#onChange = onChange; this.#createContext = createContext; this.#loadEngine = loadEngine; this.#media = mediaDevices;
  }
  get snapshot() {
    const run = this.#run;
    return { status: run?.status ?? 'stopped', sampleRate: run?.context?.sampleRate ?? null, modelInfo: run?.modelInfo ?? null, message: this.#message };
  }
  #emit() { this.#onChange(this.snapshot); }
  #check(run) { if (this.#run !== run || run.abort.signal.aborted) throw cancelled(); }
  async start({ modelText, kind = 'file', wav = null, deviceId = '', inputDb = 0, outputDb = -18 }) {
    if (this.#run) throw new Error('Pare a sessão atual antes de iniciar outra.');
    const model = readNAM(modelText), inputGain = dbGain(inputDb, -24, 24), outputGain = dbGain(outputDb, -60, 0);
    if (!['file', 'live'].includes(kind)) throw new Error('Fonte de áudio inválida.');
    if (kind === 'file' && (!wav?.samples?.length || !Number.isFinite(wav.rate))) throw new Error('Escolha um WAV de entrada.');
    const run = { abort: new AbortController(), status: 'loading', context: null, source: null, node: null, stream: null };
    this.#run = run; this.#message = ''; this.#emit();
    try {
      run.context = this.#createContext({ sampleRate: model.sampleRate, latencyHint: 'interactive' });
      const context = run.context;
      await operation(context.resume(), run.abort.signal); this.#check(run);
      const { NamEngine } = await operation(this.#loadEngine(), run.abort.signal); this.#check(run);
      const engine = await operation(NamEngine.attach(context, { assetBaseUrl: new URL('../assets/nam/', import.meta.url) }), run.abort.signal); this.#check(run);
      run.node = await operation(engine.createNode(), run.abort.signal); this.#check(run);
      try { run.modelInfo = await operation(run.node.loadModel(model.text), run.abort.signal); }
      catch (error) {
        if (error.name === 'AbortError') throw error;
        throw new Error(`O motor não conseguiu carregar este modelo NAM: ${error.message}`);
      }
      this.#check(run);
      if (run.modelInfo.expectedSampleRate > 0 && run.modelInfo.expectedSampleRate !== context.sampleRate) throw new Error(`O modelo exige ${run.modelInfo.expectedSampleRate} Hz; a sessão abriu em ${context.sampleRate} Hz.`);
      run.node.onprocessorerror = () => { if (this.#run === run) void this.stop('O processador NAM falhou.'); };
      run.inputGain = context.createGain(); run.inputGain.gain.value = inputGain;
      run.outputGain = context.createGain(); run.outputGain.gain.value = 0;
      if (kind === 'live') {
        if (!this.#media?.getUserMedia) throw new Error('Entrada de áudio indisponível neste navegador.');
        const pending = this.#media.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) }, video: false });
        // If permission resolves after stop/timeout, release that late stream too.
        pending.then(stream => { if (this.#run !== run || run.abort.signal.aborted) stream.getTracks().forEach(track => track.stop()); }, () => {});
        run.stream = await operation(pending, run.abort.signal); this.#check(run);
        run.source = context.createMediaStreamSource(run.stream);
        run.stream.getTracks().forEach(track => track.addEventListener('ended', () => { if (this.#run === run) void this.stop('A entrada de áudio foi encerrada.'); }, { once: true }));
      } else {
        const buffer = context.createBuffer(1, wav.samples.length, wav.rate); buffer.copyToChannel(wav.samples, 0);
        run.source = context.createBufferSource(); run.source.buffer = buffer;
        run.source.onended = () => { if (this.#run === run) void this.stop('O WAV terminou.'); };
      }
      this.#check(run);
      run.source.connect(run.inputGain).connect(run.node).connect(run.outputGain).connect(context.destination);
      run.outputGain.gain.setTargetAtTime(outputGain, context.currentTime, .015);
      run.status = 'running'; this.#emit();
      if (kind === 'file') run.source.start();
      return this.snapshot;
    } catch (error) {
      if (this.#run === run) { this.#run = null; this.#message = error.message; run.abort.abort(); this.#emit(); }
      await this.#cleanup(run); throw error;
    }
  }
  setGains(inputDb, outputDb) {
    const inputGain = dbGain(inputDb, -24, 24), outputGain = dbGain(outputDb, -60, 0), run = this.#run;
    if (!run?.inputGain || !run.outputGain) return;
    run.inputGain.gain.setTargetAtTime(inputGain, run.context.currentTime, .015);
    run.outputGain.gain.setTargetAtTime(outputGain, run.context.currentTime, .015);
  }
  async stop(reason = '') {
    const run = this.#run; this.#run = null; this.#message = reason;
    if (run) run.abort.abort(); this.#emit();
    if (run) await this.#cleanup(run);
    return reason;
  }
  async #cleanup(run) {
    if (run.cleaned) return; run.cleaned = true;
    try { run.source?.stop?.(); } catch { /* already ended */ }
    try { run.source?.disconnect(); } catch { /* already disconnected */ }
    run.stream?.getTracks().forEach(track => track.stop());
    try { run.outputGain?.disconnect(); } catch { /* already disconnected */ }
    if (run.node) { run.node.onprocessorerror = null; try { run.node.disconnect(); } catch {} void run.node.dispose().catch(() => {}); }
    if (run.context && run.context.state !== 'closed') await operation(run.context.close(), new AbortController().signal, 1000).catch(() => {});
  }
}
