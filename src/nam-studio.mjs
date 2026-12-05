import { NAM_MAX_BYTES, NamAudioSession, readNAM } from './nam-audio.mjs';
import { parseWAV } from './audio.mjs';
const $ = selector => document.querySelector(selector);
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = { model: null, wav: null, kind: 'file', device: '', devices: [], inputDb: 0, outputDb: -18, fileBusy: false, generation: 0 };
let notify = () => {};
const session = new NamAudioSession({ onChange: () => updateNAM() });
const supported = () => isSecureContext && Boolean(globalThis.AudioContext && globalThis.AudioWorkletNode);

export function namView() {
  const snapshot = session.snapshot, locked = snapshot.status !== 'stopped';
  return `<div class="nam-layout"><section class="nam-setup"><div class="nam-model"><div class="nam-art" aria-hidden="true"></div><div><h2>Modelo NAM</h2><button id="choose-nam">Escolher modelo .nam</button><input type="file" id="nam-file" accept=".nam,application/json" hidden><p class="nam-file-label" id="nam-model-name">${state.model ? escape(state.model.name) : 'Nenhum modelo selecionado'}</p><p class="helper" id="nam-model-hint">${state.model ? 'Arquivo selecionado, validação pelo motor ao iniciar.' : 'NAM, incluindo A2 em formatos aceitos pelo motor.'}</p></div></div>
  <div class="nam-source"><h2>Fonte de áudio</h2><label for="nam-source-kind">Usar como entrada</label><select id="nam-source-kind" ${locked ? 'disabled' : ''}><option value="file" ${state.kind === 'file' ? 'selected' : ''}>Arquivo WAV</option><option value="live" ${state.kind === 'live' ? 'selected' : ''}>Entrada de áudio</option></select>
  <div id="nam-file-source" ${state.kind === 'file' ? '' : 'hidden'}><button id="choose-nam-wav">Escolher WAV</button><input type="file" id="nam-wav-file" accept=".wav,audio/wav" hidden><p class="nam-file-label">${state.wav ? escape(state.wav.name) : 'Nenhum WAV selecionado'}</p></div>
  <div id="nam-live-source" ${state.kind === 'live' ? '' : 'hidden'}><label for="nam-device">Entrada de áudio</label><select id="nam-device"><option value="">Padrão do sistema</option>${state.devices.map(device => `<option value="${escape(device.deviceId)}" ${state.device === device.deviceId ? 'selected' : ''}>${escape(device.label || 'Entrada de áudio sem nome')}</option>`).join('')}</select><button id="nam-refresh-devices">Atualizar entradas</button><p class="helper">A permissão de microfone é solicitada somente ao iniciar. Use fones para monitorar a entrada.</p></div>
  <p class="nam-note">Para tocar ao vivo, conecte uma interface de áudio.</p></div></section>
  <section class="nam-process"><h2>Processamento</h2><p id="nam-status" class="nam-status" role="status" aria-live="polite">Parado</p><div class="nam-gains">${gain('input', 'Entrada', -24, 24, state.inputDb)}${gain('output', 'Saída', -60, 0, state.outputDb)}</div><div class="actions nam-transport"><button id="nam-start" class="primary">Iniciar NAM</button><button id="nam-stop">Parar</button></div><p class="nam-note">O áudio e o modelo são processados neste navegador.</p><p class="helper" id="nam-runtime-info"></p><p class="helper">A conexão USB-MIDI da Cube Baby é independente deste processamento.</p></section></div>
  <section class="nam-result" aria-live="polite"><h2 id="nam-result-title">Nenhum modelo carregado.</h2><p id="nam-result-copy">Escolha um arquivo .nam e uma fonte de áudio para habilitar o processamento.</p></section><p class="helper">Arquivos de até 20 MB ficam somente nesta sessão do navegador. O bloco executa o modelo NAM, sem acrescentar os efeitos ou o IR da Cube Baby.</p>`;
}
function gain(key, label, min, max, value) {
  return `<div class="nam-gain"><label for="nam-${key}-gain">${label}</label><input type="range" id="nam-${key}-gain" min="${min}" max="${max}" value="${value}" step="1" style="--range-fill:${(value - min) / (max - min) * 100}%" aria-label="Ganho de ${label.toLowerCase()} NAM"><output id="nam-${key}-db" for="nam-${key}-gain">${value} dB</output></div>`;
}
function updateNAM() {
  if (!$('#nam-start')) return;
  const snapshot = session.snapshot, active = snapshot.status === 'running', loading = snapshot.status === 'loading';
  const locked = active || loading || state.fileBusy;
  $('#nam-status').textContent = active ? 'Em execução neste navegador' : loading ? 'Carregando o motor…' : 'Parado';
  $('#nam-status').dataset.active = String(active);
  $('#nam-start').disabled = !supported() || locked || !state.model || (state.kind === 'file' && !state.wav);
  $('#nam-stop').disabled = !active && !loading;
  for (const id of ['#choose-nam', '#choose-nam-wav', '#nam-source-kind', '#nam-device', '#nam-refresh-devices']) if ($(id)) $(id).disabled = locked;
  $('#nam-runtime-info').textContent = !supported() ? 'AudioWorklet indisponível. Use um navegador compatível em HTTPS ou localhost.' : snapshot.sampleRate && active ? `Áudio em ${snapshot.sampleRate.toLocaleString('pt-BR')} Hz · modelo validado pelo motor` : snapshot.message || '';
  $('#nam-model-hint').textContent = active ? 'Arquivo validado pelo motor nesta sessão.' : state.model ? 'Arquivo selecionado, validação pelo motor ao iniciar.' : 'NAM, incluindo A2 em formatos aceitos pelo motor.';
  $('#nam-result-title').textContent = active ? 'Modelo ativo no navegador.' : loading ? 'Preparando o áudio…' : state.model ? 'Modelo selecionado.' : 'Nenhum modelo carregado.';
  $('#nam-result-copy').textContent = active ? 'O processamento está ativo no computador. Nenhum modelo é enviado ao pedal.' : state.model ? 'Inicie para validar o modelo no motor e ouvir a fonte selecionada.' : 'Escolha um arquivo .nam e uma fonte de áudio para habilitar o processamento.';
}
async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) throw new Error('Listagem de entradas de áudio indisponível.');
  state.devices = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput');
  const select = $('#nam-device'); if (!select) return;
  select.innerHTML = '<option value="">Padrão do sistema</option>' + state.devices.map(device => `<option value="${escape(device.deviceId)}">${escape(device.label || 'Entrada de áudio sem nome')}</option>`).join('');
  if (state.devices.some(device => device.deviceId === state.device)) select.value = state.device; else { state.device = ''; select.value = ''; }
}
async function readFile(file, kind) {
  if (!file) return;
  const generation = ++state.generation; state.fileBusy = true; updateNAM();
  try {
    if (file.size > NAM_MAX_BYTES) throw new Error('O arquivo excede 20 MB.');
    if (kind === 'model') { const model = readNAM(await file.text()); if (generation === state.generation) state.model = { ...model, name: file.name }; }
    else { const wav = parseWAV(await file.arrayBuffer()); if (generation === state.generation) state.wav = { ...wav, name: file.name }; }
    if (generation !== state.generation) return;
    // Re-render only this view; selected files remain in memory, never in device presets.
    if ($('#main').dataset.page === 'nam') {
      $('#main').innerHTML = $('#main').querySelector('.page-heading').outerHTML + namView();
      bindNamStudio({ notify });
    }
    notify(kind === 'model' ? 'Modelo selecionado. O motor fará a validação ao iniciar.' : 'WAV selecionado como entrada do NAM.');
  } catch (error) { notify(error.message, 'error'); }
  finally { if (generation === state.generation) { state.fileBusy = false; updateNAM(); } }
}
export function bindNamStudio(options) {
  notify = options.notify;
  $('#choose-nam').onclick = () => $('#nam-file').click();
  $('#nam-file').onchange = event => void readFile(event.target.files[0], 'model');
  $('#choose-nam-wav').onclick = () => $('#nam-wav-file').click();
  $('#nam-wav-file').onchange = event => void readFile(event.target.files[0], 'wav');
  $('#nam-source-kind').onchange = event => { state.kind = event.target.value; $('#nam-file-source').hidden = state.kind !== 'file'; $('#nam-live-source').hidden = state.kind !== 'live'; updateNAM(); };
  $('#nam-device').onchange = event => state.device = event.target.value;
  $('#nam-refresh-devices').onclick = () => void refreshDevices().catch(error => notify(error.message, 'error'));
  for (const key of ['input', 'output']) $(`#nam-${key}-gain`).oninput = event => {
    const value = Number(event.target.value);
    event.target.style.setProperty('--range-fill', `${(value - Number(event.target.min)) / (Number(event.target.max) - Number(event.target.min)) * 100}%`);
    state[`${key}Db`] = value; $(`#nam-${key}-db`).textContent = `${value} dB`;
    try { session.setGains(state.inputDb, state.outputDb); } catch (error) { notify(error.message, 'error'); }
  };
  $('#nam-start').onclick = async () => {
    if (!state.model) return;
    try {
      await session.start({ modelText: state.model.text, kind: state.kind, wav: state.wav, deviceId: state.device, inputDb: state.inputDb, outputDb: state.outputDb });
      if (state.kind === 'live') void refreshDevices().catch(() => {});
    } catch (error) { notify(error.message, error.name === 'AbortError' ? '' : 'error'); }
    finally { updateNAM(); }
  };
  $('#nam-stop').onclick = () => void session.stop().finally(updateNAM);
  updateNAM();
}
window.addEventListener('pagehide', () => { void session.stop(); });
