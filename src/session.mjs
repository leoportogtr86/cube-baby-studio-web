import { bankReadRequest, bytes, decode, identityRequest, irReadPlan, temporaryParameterRequest, PARAMETERS, hex } from './protocol.mjs';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Typed operations only; temporary edits require explicit per-slot opt-in.
export class PedalSession {
  #input; #output; #pending = null; #busy = false; #generation = 0; #open = false;
  #recognized = false; #liveSlot = null; #timeout; #log; #onDisconnect; #access;
  constructor({ access, input, output, log = () => {}, onDisconnect = () => {}, timeout = 2500 }) {
    this.#access = access; this.#input = input; this.#output = output;
    this.#timeout = timeout; this.#log = log; this.#onDisconnect = onDisconnect;
  }
  get connected() { return this.#open && this.#recognized; }
  async connect() {
    return this.#exclusive(async generation => {
      await this.#input.open(); this.#assertGeneration(generation);
      await this.#output.open(); this.#assertGeneration(generation);
      this.#open = true;
      this.#input.onmidimessage = event => this.#receive(event.data, generation);
      this.#access.addEventListener('statechange', this.#stateChange);
      const identity = await this.#handshake(generation);
      const bank = await this.#readBank(); this.#assertGeneration(generation);
      this.#recognized = true;
      return { identity, bank };
    }, false);
  }
  async readBank() {
    return this.#exclusive(async generation => {
      await this.#handshake(generation); return this.#readBank();
    });
  }
  async readIR(slot, progress = () => {}) {
    const plan = irReadPlan(slot);
    return this.#exclusive(async generation => {
      await this.#handshake(generation);
      const result = new Uint8Array(4096); let offset = 0;
      for (const chunk of plan) {
        this.#assertGeneration(generation);
        const response = await this.#request(chunk.request, msg => msg.kind === 'memory' && msg.memory === 0 && msg.address === chunk.address && msg.data.length === chunk.length);
        result.set(response.data, offset); offset += chunk.length; progress(offset / 4096);
      }
      return result;
    });
  }
  setLiveSlot(slot) {
    if (slot !== null && (!this.connected || !Number.isInteger(slot) || slot < 0 || slot > 2)) throw new Error('Conecte e leia o pedal antes de habilitar ajustes.');
    this.#liveSlot = slot;
  }
  async writeTemporary(slot, key, value) {
    const request = temporaryParameterRequest(slot, key, value);
    const allowed = () => {
      if (this.#liveSlot !== slot) throw new Error('Envio temporário desativado para este slot.');
    };
    allowed();
    return this.#exclusive(async generation => {
      await this.#handshake(generation); allowed();
      const ack = await this.#request(request, msg => msg.kind === 'ack');
      this.#log('SYS', [], `RAM ${'ABC'[slot]} · ${key}=${value} · ACK ${ack.value} (efeito sonoro não verificado)`);
      return ack;
    });
  }
  async #readBank() {
    const response = await this.#request(bankReadRequest(), msg => msg.kind === 'memory' && msg.memory === 5 && msg.address === 0 && msg.data.length === 48);
    return bytes(response.data, 48);
  }
  async #handshake(generation) {
    const identity = await this.#request(identityRequest(), msg => msg.kind === 'identity');
    if (identity.name !== 'SINCO-CubeBaby') throw new Error(`Identidade não suportada: ${identity.name}. Nenhuma operação de memória enviada.`);
    await wait(80); this.#assertGeneration(generation); return identity;
  }
  async #exclusive(operation, requireConnected = true) {
    if (this.#busy) throw new Error('Aguarde a operação atual.');
    if (requireConnected && !this.connected) throw new Error('Reconecte o pedal antes de continuar.');
    this.#busy = true;
    try { return await operation(this.#generation); }
    catch (error) { await this.disconnect(error.message); throw error; }
    finally { this.#busy = false; }
  }
  #assertGeneration(generation) {
    if (generation !== this.#generation) throw new Error('Sessão encerrada.');
  }
  #request(request, matches) {
    if (!this.#open || this.#pending) return Promise.reject(new Error('Sessão indisponível.'));
    // Defense in depth: reads or one exact documented RAM parameter; never ROM writes.
    const decoded = decode(request);
    const bank = decoded.kind === 'read' && decoded.memory === 5 && decoded.address === 0 && decoded.length === 48;
    const ir = decoded.kind === 'read' && decoded.memory === 0 && decoded.address >= 0x69000 && decoded.address + decoded.length <= 0x71000 && decoded.length <= 113;
    const identity = decoded.kind === 'unknown' && decoded.type === 0x11 && decoded.content.length === 0;
    const temporary = this.#liveSlot !== null && PARAMETERS.some(field => {
      const content = decoded.kind === 'unknown' && decoded.type === 0x22 ? decoded.content : [];
      return content.length === 9 && content[8] <= field.max && hex(request) === hex(temporaryParameterRequest(this.#liveSlot, field.key, content[8]));
    });
    if (!identity && !bank && !ir && !temporary) return Promise.reject(new Error('Operação não permitida nesta versão.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending = null;
        reject(new Error('O pedal não respondeu a tempo. Reconecte; nenhum comando foi repetido.'));
      }, this.#timeout);
      this.#pending = { matches, resolve, reject, timer };
      try { this.#log('TX', request, temporary ? `Edição RAM ${'ABC'[this.#liveSlot]}` : 'Leitura USB'); this.#output.send(request); }
      catch (error) { clearTimeout(timer); this.#pending = null; reject(error); }
    });
  }
  #receive(raw, generation) {
    if (generation !== this.#generation || !this.#open) return;
    this.#log('RX', raw, 'MIDI recebido');
    try {
      const message = decode(raw), pending = this.#pending;
      if (pending?.matches(message)) { clearTimeout(pending.timer); this.#pending = null; pending.resolve(message); }
    } catch (error) { this.#log('SYS', [], error.message); }
  }
  #stateChange = () => {
    if (this.#input.state === 'disconnected' || this.#output.state === 'disconnected') void this.disconnect('Dispositivo removido. Reconexão manual necessária.');
  };
  async disconnect(reason = 'Sessão USB encerrada.') {
    this.#liveSlot = null; this.#generation++; this.#open = false; this.#recognized = false;
    this.#access.removeEventListener('statechange', this.#stateChange);
    this.#input.onmidimessage = null;
    if (this.#pending) { clearTimeout(this.#pending.timer); this.#pending.reject(new Error(reason)); this.#pending = null; }
    this.#onDisconnect(reason);
    await Promise.allSettled([this.#input.close(), this.#output.close()]);
  }
}

// Kept for consumers of the initial read-only API; opt-in is still required.
export { PedalSession as ReadOnlySession };
