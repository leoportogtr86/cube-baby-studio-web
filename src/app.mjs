import { BLOCKS, PARAMETERS, PROFILE, bytes, decodeIR, hex, simulatedBank, updateParameter } from './protocol.mjs';
import { Library, MAX_BYTES, createPreset, presetBytes, referenceTime, textLength, truncateText } from './library.mjs';
import { TemporaryEditor } from './temporary-editor.mjs';
import { PedalSession } from './session.mjs';
import { convertIR, parseWAV, wavFile } from './audio.mjs';
import { icon, star, dial, cables, waveSketch } from './visuals.mjs';
import { namView, bindNamStudio } from './nam-studio.mjs';
import { modulationEffect, modulationValue, rememberModulation, selectModulation } from './modulation.mjs';

const $ = selector => document.querySelector(selector);
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const names = { editor: 'Editor', library: 'Biblioteca', nam: 'NAM Studio', ir: 'IR Studio', midi: 'MIDI Lab', settings: 'Ajustes' };
const library = new Library();
const state = { page: 'editor', slot: 0, block: 'amp', all: false, draft: simulatedBank(), sources: ['simulated', 'simulated', 'simulated'],
  dirty: false, presets: [], filter: '', session: null, midi: null, busy: false, snapshot: null,
  events: [], ir: null, irBackup: null, irSlot: 0, editID: null, audio: null, audioURL: null, audioPlaying: false };
let confirmation = null, storageWarning = null;
let transmissionStatus = 'Ajustes locais · envio ao pedal desligado.';
const temporaryEditor = new TemporaryEditor(message => {
  transmissionStatus = message;
  const label = $('#transmission-status'); if (label) label.textContent = message;
  const toggle = $('#live-edit'); if (toggle) toggle.checked = temporaryEditor.enabled;
  updateConnection();
});
const modulationMemory = [{}, {}, {}];

function notify(message, type = '') {
  const notice = $('#notice'); notice.className = `notice ${type}`; notice.hidden = false;
  notice.replaceChildren();
  const close = document.createElement('button'); close.textContent = '×'; close.setAttribute('aria-label', 'Dispensar aviso'); close.onclick = () => notice.hidden = true;
  notice.append(close, document.createTextNode(message));
}
function report(error) { notify(error?.message || String(error), 'error'); }
function log(direction, raw, summary) {
  state.events.push({ date: new Date().toISOString(), direction, bytes: Array.from(raw), summary });
  if (state.events.length > 1000) state.events.shift();
  if (state.page === 'midi') renderLog();
}
function download(name, value, type = 'application/json') {
  const blob = new Blob([typeof value === 'string' || value instanceof ArrayBuffer ? value : JSON.stringify(value, null, 2)], { type });
  const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function persistDraft() {
  try { localStorage.setItem('cube-studio-draft-v1', JSON.stringify({ bytes: Array.from(state.draft), sources: state.sources, dirty: state.dirty })); }
  catch { notify('O navegador não conseguiu guardar o rascunho. Exporte um preset para preservá-lo.', 'error'); }
}
function confirmAction(title, copy, action) {
  confirmation = action; $('#confirm-title').textContent = title; $('#confirm-copy').textContent = copy; $('#confirm-dialog').showModal();
}
async function busy(operation) {
  if (state.busy) return;
  state.busy = true; updateConnection();
  try { await operation(); } catch (error) { report(error); }
  finally { state.busy = false; updateConnection(); }
}
function updateConnection() {
  const connected = state.session?.connected === true;
  $('#main').inert = state.busy;
  document.body.dataset.usb = String(connected);
  $('#mode').textContent = connected ? (temporaryEditor.enabled ? 'USB · ajustes RAM' : 'USB · leitura') : 'Simulador';
  $('#connect').textContent = state.busy ? 'Aguarde…' : connected ? 'Desconectar' : 'Conectar USB';
  $('#connect').disabled = state.busy;
  $('#connection-state').textContent = connected ? (temporaryEditor.enabled ? 'SINCO-CubeBaby · envio temporário ativo.' : 'SINCO-CubeBaby · conectado; ajustes locais.') : 'Simulador · nenhuma conexão com o pedal.';
  document.querySelectorAll('[data-needs-usb]').forEach(button => button.disabled = !connected || state.busy || temporaryEditor.enabled);
  $('#open-session').disabled = state.busy || !$('#midi-input').value || !$('#midi-output').value;
  $('#grant-midi').disabled = state.busy;
  if ($('#live-edit')) $('#live-edit').disabled = !connected || state.busy;
}
function heading(title, subtitle) {
  const endings = ['timbre.', 'timbres.', 'gabinete.', 'à vista.', 'trabalho.', 'navegador.'];
  let text = escape(title);
  const ending = endings.find(value => title.endsWith(value));
  if (ending) text = text.slice(0, -ending.length) + `<em>${ending}</em>`;
  return `<div class="page-heading"><div class="title-line"><h1>${text}</h1>${star()}</div><p>${escape(subtitle)}</p></div>`;
}
function render() {
  const page = location.hash.slice(1);
  state.page = Object.hasOwn(names, page) ? page : 'editor';
  $('#page-name').textContent = names[state.page];
  $('#main').dataset.page = state.page;
  document.title = `${names[state.page]} · Cube Baby Studio`;
  document.querySelectorAll('nav a').forEach(link => {
    const active = link.dataset.page === state.page;
    link.classList.toggle('active', active); if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  const views = { editor: editorView, library: libraryView, nam: () => heading('Seu amp, no navegador.', 'Processamento de áudio no computador. O modelo não é enviado à Cube Baby.') + namView(), ir: irView, midi: midiView, settings: settingsView };
  $('#main').innerHTML = views[state.page]();
  bindView(); updateConnection();
  if (state.page === 'ir' && state.ir) drawWave();
  if (state.page === 'midi') renderLog();
}
function control(field) {
  if (field.key === 'modulation') return modulationControl(state.draft[state.slot * 16 + 8]);
  const value = state.draft[state.slot * 16 + field.offset], id = `parameter-${field.key}`, invalid = value > field.max;
  const options = field.max === 1 || field.key === 'type' || field.key === 'cabinet';
  const name = field.key === 'type' ? 'Tipo' : field.label;
  if (options) return `<div class="control select-control"><label for="${id}">${name}</label><select id="${id}" data-param="${field.key}">${invalid ? `<option value="${value}" selected>Desconhecido (${value})</option>` : ''}${Array.from({ length: field.max + 1 }, (_, i) => `<option value="${i}" ${i === value ? 'selected' : ''}>${field.max === 1 ? ['Desligado', 'Ligado'][i] : i}</option>`).join('')}</select>${invalid ? '<span class="unsupported">Byte fora da faixa conhecida preservado.</span>' : ''}</div>`;
  return `<div class="control">${dial(value, field.max)}<label for="${id}">${field.label}</label><input id="${id}" type="range" style="--range-fill:${Math.min(value, field.max) / field.max * 100}%" min="0" max="${field.max}" value="${Math.min(value, field.max)}" data-param="${field.key}" aria-label="${field.label}" ${invalid ? 'disabled' : ''}><span class="numeric"><input type="number" min="0" max="${field.max}" value="${value}" data-param="${field.key}" aria-label="${field.label} exato"><span>/ ${field.max}</span></span>${invalid ? '<span class="unsupported">Valor desconhecido preservado; digite um valor válido para substituir.</span>' : ''}</div>`;
}
function editorView() {
  const block = BLOCKS.find(b => b.key === state.block), fields = state.all ? PARAMETERS : PARAMETERS.filter(p => block.fields.includes(p.key));
  return heading('Seu próximo timbre.', 'Ajuste o rascunho. Salve suas ideias.') + `
    <div class="slotbar"><div class="slots" aria-label="Alvo do rascunho">${['A', 'B', 'C'].map((slot, i) => `<button data-slot="${i}" aria-pressed="${i === state.slot}">${slot}</button>`).join('')}</div><span class="draft-name">Rascunho ${['A', 'B', 'C'][state.slot]}<span id="dirty-mark">${state.dirty ? ' · editado' : ''}</span></span><div class="actions"><button class="primary" id="save-preset">Salvar na biblioteca</button></div></div>
    <section class="panel live-edit-panel"><label class="live-edit-label"><input id="live-edit" type="checkbox" ${temporaryEditor.enabled ? 'checked' : ''} ${!state.session?.connected || state.busy ? 'disabled' : ''}> Enviar ajustes ao pedal · RAM</label><p id="transmission-status" role="status">${escape(transmissionStatus)}</p><p class="helper">Ative o mesmo preset ${'ABC'[state.slot]} no pedal. Só novos movimentos são enviados. Não grava presets; desligar não desfaz ajustes já enviados. Som ainda requer validação física.</p></section>
    <section class="workbench" aria-label="Blocos de efeitos"><span class="workbench-note" aria-hidden="true">escolha um pedal<svg viewBox="0 0 65 50"><path d="M60 3C32 7 18 18 11 42m-4-14 3 16 15-7"/></svg></span>${cables()}<span class="port-label port-in">IN</span><div class="pedal-chain">${BLOCKS.map(effectTile).join('')}</div><span class="port-label port-out">OUT</span></section>
    <section class="panel inspector"><div class="panel-heading"><div><h2 id="inspector-title">${state.all ? 'Todos os controles' : block.key === 'mod' ? modulationEffect(state.draft[state.slot * 16 + 8]).title : block.title}</h2><p>${!state.all && block.key === 'mod' ? 'Escolha o efeito e encontre seu ajuste.' : 'Valores brutos do perfil'}</p></div><div class="actions"><button id="show-all">${state.all ? 'Voltar ao bloco' : 'Mostrar todos'}</button></div></div><div class="inspector-content ${fields.some(p => p.max === 1 || ['type', 'cabinet'].includes(p.key)) ? '' : 'only-ranges'}"><div class="select-controls">${fields.filter(p => p.max === 1 || ['type', 'cabinet'].includes(p.key)).map(control).join('')}</div><div class="control-grid">${fields.filter(p => p.max !== 1 && !['type', 'cabinet'].includes(p.key)).map(control).join('')}</div></div></section>
    <div class="toolbar"><p class="small muted">Selecionar A/B/C não troca o preset ativo no pedal.</p><div class="actions"><button id="export-draft">Exportar rascunho</button><button id="reload-bank" data-needs-usb>Reler banco USB</button></div></div>
    <section class="nam-entry"><div><h2>NAM no navegador</h2><p>Processamento de áudio no computador. O modelo não é enviado à Cube Baby.</p></div><a class="button-link" href="#nam">Abrir NAM Studio</a></section>
    <p class="helper">${state.sources[state.slot] === 'simulated' ? 'Rascunho de demonstração local.' : 'Rascunho originado de leitura ou arquivo local.'} A seleção de blocos organiza os controles; não representa processamento de áudio no navegador.</p>`;
}
function effectTile(block, index) {
  const mode = block.key === 'mod' ? modulationEffect(state.draft[state.slot * 16 + 8]) : null;
  if (mode) rememberModulation(mode.raw, modulationMemory[state.slot]);
  const label = mode ? `Editar Modulação: ${mode.name}` : `Editar ${block.title}`;
  return `<button class="effect ${block.key} ${mode ? 'modulation-' + mode.key : ''}" data-block="${block.key}" aria-pressed="${state.block === block.key}" aria-label="${label}"><span class="pedal-art ${mode?.supported ? 'modulation-art' : ''}" style="--pedal-index:${index};--modulation-index:${mode?.artIndex ?? 0}" aria-hidden="true"></span><span class="pedal-caption">${mode ? mode.name : block.title}</span><span class="selection-mark" aria-hidden="true"></span></button>`;
}
function modulationControl(raw) {
  const mode = modulationEffect(raw);
  return `<div class="modulation-control" data-parameter="modulation"><div class="modulation-choice"><label for="modulation-effect">Efeito</label><select id="modulation-effect" data-modulation-effect>${!mode.supported ? '<option value="unknown" selected disabled>Valor não reconhecido</option>' : ''}${[['chorus', 'Chorus'], ['phaser', 'Phaser'], ['off', 'Desligado']].map(([key, name]) => `<option value="${key}" ${mode.key === key ? 'selected' : ''}>${name}</option>`).join('')}</select></div>${mode.enabled ? `<div class="control modulation-adjust">${dial(mode.variation, 6)}<label for="modulation-adjust">Ajuste</label><input id="modulation-adjust" type="range" min="0" max="6" step="1" value="${mode.variation}" data-modulation-adjust aria-label="Ajuste de ${mode.name}" aria-valuetext="Posição ${mode.variation + 1} de 7, ${mode.name}" style="--range-fill:${mode.variation / 6 * 100}%"><span class="variation-note">7 posições</span></div>` : ''}<p class="modulation-help" role="status">${!mode.supported ? `O valor ${raw} não é reconhecido. Escolha um efeito somente para substituí-lo no rascunho.` : mode.enabled ? 'A arte acompanha o efeito. Experimente as posições para encontrar seu ajuste.' : 'Modulação desligada neste rascunho.'}</p></div>`;
}
function setModulation(raw) {
  const start = state.slot * 16;
  rememberModulation(state.draft[start + 8], modulationMemory[state.slot]);
  const preset = updateParameter(state.draft.slice(start, start + 16), 'modulation', raw);
  state.draft.set(preset, start); state.dirty = true; persistDraft();
  temporaryEditor.change(state.slot, 'modulation', raw);
  rememberModulation(raw, modulationMemory[state.slot]);
  $('#dirty-mark').textContent = ' · editado';
  const tile = document.querySelector('[data-block="mod"]');
  const mode = modulationEffect(raw);
  tile.classList.remove('modulation-chorus', 'modulation-phaser', 'modulation-off', 'modulation-unknown');
  tile.classList.add(`modulation-${mode.key}`);
  tile.setAttribute('aria-label', `Editar Modulação: ${mode.name}`);
  const art = tile.querySelector('.pedal-art');
  art.classList.toggle('modulation-art', mode.supported);
  art.style.setProperty('--modulation-index', mode.artIndex ?? 0);
  tile.querySelector('.pedal-caption').textContent = mode.name;
  if (state.block === 'mod' && !state.all) $('#inspector-title').textContent = modulationEffect(raw).title;
}
function bindModulationControls() {
  const selector = $('[data-modulation-effect]');
  if (!selector) return;
  selector.onchange = () => {
    try {
      const raw = selectModulation(state.draft[state.slot * 16 + 8], selector.value, modulationMemory[state.slot]);
      setModulation(raw);
      const current = $('.modulation-control'); current.outerHTML = modulationControl(raw);
      bindModulationControls(); $('[data-modulation-effect]').focus({ preventScroll: true });
    } catch (error) { report(error); }
  };
  const adjustment = $('[data-modulation-adjust]');
  if (adjustment) adjustment.oninput = () => {
    try {
      const mode = modulationEffect(state.draft[state.slot * 16 + 8]);
      const variation = Number(adjustment.value);
      setModulation(modulationValue(mode.key, variation));
      adjustment.style.setProperty('--range-fill', `${variation / 6 * 100}%`);
      adjustment.setAttribute('aria-valuetext', `Posição ${variation + 1} de 7, ${mode.name}`);
      adjustment.closest('.control').querySelector('.dial').style.setProperty('--dial-angle', `${-140 + 280 * variation / 6}deg`);
    } catch (error) { report(error); }
  };
}
function libraryView() {
  return heading('Sua coleção de timbres.', 'Ideias salvas neste navegador. Arquivos compatíveis com o app macOS.') + `
    <div class="toolbar"><input id="search" class="search" type="search" aria-label="Buscar timbres" placeholder="Buscar por nome ou categoria" value="${escape(state.filter)}"><div class="actions"><button id="import-library">Importar JSON</button><input id="library-file" type="file" accept=".json,application/json" hidden><button id="export-library">Exportar biblioteca</button></div></div>
    <section class="panel" id="preset-list"></section><p class="helper">Exporte uma cópia para guardar fora do navegador. A biblioteca não é sincronizada entre computadores.</p>`;
}
function renderPresets() {
  const list = state.presets.filter(p => `${p.name} ${p.category}`.toLocaleLowerCase().includes(state.filter.toLocaleLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
  $('#preset-list').innerHTML = list.length ? `<div class="preset-list">${list.map(p => `<article class="preset-row"><span class="preset-stamp" aria-hidden="true">${icon('library')}</span><div class="preset-meta"><h3>${escape(p.name)}</h3><p>${escape(p.category)} · ${new Date(p.updatedAt * 1000 + Date.UTC(2001, 0, 1)).toLocaleDateString('pt-BR')}${p.deviceProfile === 'simulated' ? ' · simulado' : ''}</p>${p.notes ? `<p>${escape(truncateText(p.notes, 150))}</p>` : ''}</div><div class="actions"><button data-preset="${p.id}" data-action="apply">Abrir no editor</button><button data-preset="${p.id}" data-action="edit">Editar</button><button data-preset="${p.id}" data-action="duplicate">Duplicar</button><button data-preset="${p.id}" data-action="export">Exportar</button><button data-preset="${p.id}" data-action="delete" class="danger">Excluir</button></div></article>`).join('')}</div>` : `<div class="empty library-empty">${state.filter ? '' : '<div class="library-art" aria-hidden="true"></div>'}<h2>${state.filter ? 'Nenhum timbre encontrado.' : 'Uma biblioteca para suas ideias.'}</h2><p>${state.filter ? 'Experimente outro nome ou categoria.' : 'Ajuste um timbre no Editor e salve sua primeira versão, ou importe um arquivo JSON.'}</p><button id="go-editor">Abrir Editor</button></div>`;
  $('#go-editor')?.addEventListener('click', () => location.hash = 'editor');
  $('#preset-list').querySelectorAll('[data-preset]').forEach(button => button.onclick = () => presetAction(button.dataset.action, button.dataset.preset));
}
function irView() {
  const info = state.ir;
  return heading('O detalhe do seu gabinete.', 'Prepare respostas de impulso e preserve leituras integrais do pedal.') + `
    <div class="two-columns"><section class="panel"><div class="panel-heading"><div><h2>IR Studio</h2><p>WAV mono ou estéreo · até 20 MB</p></div><button id="import-wav">Importar WAV</button><input id="wav-file" type="file" accept=".wav,audio/wav" hidden></div>
    ${info ? `<p class="small wrap-anywhere">${escape(info.name)}</p><canvas id="waveform" role="img" aria-label="Forma de onda do IR convertido"></canvas><div class="specs"><span>Preparado<strong>48 kHz · mono</strong></span><span>Janela<strong>512 amostras</strong></span><span>Duração<strong>10,67 ms</strong></span></div><div class="actions"><button id="preview-audio">${state.audioPlaying ? 'Parar prévia' : 'Ouvir prévia'}</button><button id="export-wav" class="primary">Exportar WAV</button></div><p class="helper">Prévia da resposta de impulso, sem simulação de amplificador ou guitarra. Conversão web independente da AVFoundation.</p>` : `<div class="wave-empty">${icon('ir')}<span>Importe um WAV para visualizar a forma de onda.</span></div><p class="helper">A conversão prepara uma janela mono de 512 amostras a 48 kHz, sem envio ao pedal.</p>`}</section>
    <section class="panel"><h2>Leitura do pedal</h2><p class="small">Setor integral de 4096 bytes. Os oito alvos pertencem ao perfil upstream; apenas o IR 1 foi lido no ensaio nativo local.</p><label>Slot IR<select id="ir-slot">${Array.from({ length: 8 }, (_, i) => `<option value="${i}" ${state.irSlot === i ? 'selected' : ''}>IR ${i + 1}${i ? ' · perfil upstream' : ' · leitura nativa observada'}</option>`).join('')}</select></label><div class="actions" style="margin-top:20px"><button id="read-ir" data-needs-usb>Ler IR por USB</button><button id="export-ir" ${state.irBackup ? '' : 'disabled'}>Exportar setor lido</button></div><progress id="ir-progress" max="1" value="0" hidden aria-label="Progresso da leitura IR"></progress><p class="helper">${state.irBackup ? `Última leitura disponível: IR ${state.irBackup.slot + 1}, 4096 bytes. Exportação preserva todos os bytes.` : 'Nenhum setor físico lido nesta sessão.'}</p><p class="helper">Gravação de IR indisponível nesta versão.</p></section></div>`;
}
function midiView() {
  return heading('Cada mensagem, à vista.', 'Tráfego da sessão USB. O simulador não produz capturas físicas.') + `<div class="toolbar"><span class="small muted">Últimos 1000 eventos · bytes originais preservados</span><div class="actions"><button id="clear-log">Limpar visualização</button><button id="export-log">Exportar JSONL</button></div></div><section class="panel"><div id="midi-log" class="log" role="log" aria-label="Eventos MIDI"></div></section>`;
}
function renderLog() {
  if (!$('#midi-log')) return;
  $('#midi-log').innerHTML = state.events.length ? state.events.map(e => `<div class="log-row"><time>${escape(e.date.slice(11, 23))}</time><strong class="${e.direction.toLowerCase()}">${e.direction}</strong><div>${escape(e.summary)}${e.bytes.length ? `<small>${hex(e.bytes).match(/.{1,2}/g).join(' ')}</small>` : ''}</div></div>`).join('') : '<div class="empty"><h2>Nenhuma mensagem capturada.</h2><p>Conecte o pedal para registrar identificação e leituras.</p></div>';
}
function settingsView() {
  return heading('Seu espaço de trabalho.', 'Conexão, armazenamento e limites desta versão.') + `<div class="settings-grid"><section class="panel"><h2>USB e compatibilidade</h2><p>Chrome e Edge desktop são os alvos iniciais. A conexão usa Web MIDI com permissão SysEx. Safari não oferece conexão MIDI direta nativa.</p><p id="settings-support" class="small">${'requestMIDIAccess' in navigator ? 'Este navegador expõe a API Web MIDI. A permissão e o pedal ainda precisam ser verificados.' : 'Web MIDI indisponível neste navegador. Editor, biblioteca e WAV continuam disponíveis.'}</p><div class="actions"><button id="settings-connect">Gerenciar conexão</button><button id="export-bank" ${state.snapshot ? '' : 'disabled'}>Exportar banco lido</button></div><p class="helper">${state.snapshot ? `Banco USB preservado: 48 bytes, lido em ${new Date(state.snapshot.date).toLocaleString('pt-BR')}.` : 'Nenhum banco USB lido nesta sessão.'}</p></section>
    <section class="panel"><h2>Armazenamento local</h2><p>A biblioteca usa IndexedDB e o rascunho é guardado neste navegador. Limpar dados do site pode remover ambos. Exporte arquivos para manter cópias independentes.</p><button id="request-storage">Solicitar armazenamento persistente</button><p id="storage-result" class="helper"></p></section>
    <section class="panel"><h2>Simulador e segurança</h2><p>Os ajustes começam locais. No Editor, habilite “Enviar ajustes ao pedal · RAM” para transmitir novos movimentos. Não há gravação persistente, erase de IR ou firmware na web. Selecionar A/B/C não muda o slot físico ativo.</p><button id="reset-simulator">Carregar demonstração do simulador</button><p class="helper">O app nativo confirmou identidade, leitura de banco e IR 1. Testes web com fixtures não comprovam compatibilidade física. Efeito audível de ajustes ao vivo permanece pendente no projeto.</p></section>
    <section class="panel"><h2>Sobre</h2><p class="small">Cube Baby Studio Web · 0.3.0 · editor e leituras USB</p><p class="small">O editor organiza parâmetros e arquivos. O áudio da guitarra continua sendo processado pelo pedal.</p><details><summary>Avisos de terceiros</summary><pre class="license" id="license-copy">Abra para carregar os avisos.</pre></details></section></div>`;
}
function bindView() {
  if (state.page === 'nam') bindNamStudio({ notify });
  if (state.page === 'editor') {
    document.querySelectorAll('[data-slot]').forEach(button => button.onclick = () => { temporaryEditor.stop('Slot alterado · ative o envio novamente para este alvo.'); state.slot = Number(button.dataset.slot); render(); });
    $('#live-edit').onchange = event => { if (event.target.checked) { try { temporaryEditor.enable(state.session, state.slot); } catch (error) { report(error); } } else temporaryEditor.stop(); render(); };
    document.querySelectorAll('[data-block]').forEach(button => button.onclick = () => { state.block = button.dataset.block; state.all = false; render(); });
    document.querySelectorAll('[data-param]').forEach(input => input.addEventListener(input.type === 'range' ? 'input' : 'change', () => {
      try {
        if (input.value === '') throw new Error('Digite um valor inteiro.');
        const start = state.slot * 16, raw = updateParameter(state.draft.slice(start, start + 16), input.dataset.param, Number(input.value));
        state.draft.set(raw, start); state.dirty = true; persistDraft();
        temporaryEditor.change(state.slot, input.dataset.param, Number(input.value));
        $('#dirty-mark').textContent = ' · editado';
        document.querySelectorAll(`[data-param="${input.dataset.param}"]`).forEach(other => { if (other !== input) other.value = input.value; other.disabled = false; });
        input.closest('.control').querySelector('.unsupported')?.remove();
        const field = PARAMETERS.find(p => p.key === input.dataset.param);
        input.closest('.control').querySelector('input[type=range]')?.style.setProperty('--range-fill', `${Number(input.value) / field.max * 100}%`);
        input.closest('.control').querySelector('.dial')?.style.setProperty('--dial-angle', `${-140 + 280 * Number(input.value) / field.max}deg`);
      } catch (error) { report(error); input.value = state.draft[state.slot * 16 + PARAMETERS.find(p => p.key === input.dataset.param).offset]; }
    }));
    bindModulationControls();
    $('#show-all').onclick = () => { state.all = !state.all; render(); };
    $('#save-preset').onclick = () => openSave();
    $('#export-draft').onclick = () => { const preset = currentPreset(`Rascunho ${'ABC'[state.slot]}`); download('cube-preset.json', { schemaVersion: 1, preset }); };
    $('#reload-bank').onclick = () => confirmAction('Reler banco USB?', 'O banco será lido novamente e substituirá os três rascunhos locais. Salve suas alterações na biblioteca antes de continuar.', () => busy(async () => {
      temporaryEditor.stop(); const bank = await state.session.readBank(); applyBank(bank); notify('Banco USB lido. Ajustes continuam locais.', 'success');
    }));
  }
  if (state.page === 'library') {
    renderPresets(); $('#search').oninput = event => { state.filter = event.target.value; renderPresets(); };
    $('#import-library').onclick = () => $('#library-file').click();
    $('#library-file').onchange = event => busy(async () => {
      const file = event.target.files[0]; if (!file) return;
      if (file.size > MAX_BYTES) throw new Error('O arquivo excede 20 MB.');
      state.presets = await library.import(await file.text()); render(); notify('Arquivo importado. Os presets existentes foram preservados.', 'success');
    });
    $('#export-library').onclick = () => download('cube-library.json', { schemaVersion: 1, presets: state.presets });
  }
  if (state.page === 'ir') {
    $('#import-wav').onclick = () => $('#wav-file').click();
    $('#wav-file').onchange = event => busy(async () => {
      const file = event.target.files[0]; if (!file) return;
      if (file.size > MAX_BYTES) throw new Error('O WAV excede 20 MB.');
      const wav = parseWAV(await file.arrayBuffer()), samples = convertIR(wav.samples, wav.rate);
      stopAudio(); state.ir = { name: file.name, samples }; render(); notify('WAV preparado localmente. Nenhum dado enviado ao pedal.', 'success');
    });
    $('#ir-slot').onchange = event => state.irSlot = Number(event.target.value);
    $('#read-ir').onclick = () => busy(async () => {
      const slot = state.irSlot; $('#ir-progress').hidden = false;
      const raw = await state.session.readIR(slot, progress => { if ($('#ir-progress')) $('#ir-progress').value = progress; });
      const image = decodeIR(raw); stopAudio(); state.irBackup = { slot, raw, date: new Date().toISOString() };
      state.ir = { name: `IR ${slot + 1} · leitura USB`, samples: image.samples }; render(); notify(`IR ${slot + 1} lido integralmente.${image.sanitized ? ' Amostras não finitas foram silenciadas apenas na prévia; bytes originais preservados.' : ''}`, 'success');
    });
    $('#export-ir').onclick = () => { const ir = state.irBackup; if (ir) download(`cube-ir-${ir.slot + 1}.json`, { schemaVersion: 1, profile: PROFILE, slot: ir.slot + 1, bytes: Array.from(ir.raw) }); };
    $('#export-wav')?.addEventListener('click', () => download('cube-ir-48000.wav', wavFile(state.ir.samples), 'audio/wav'));
    $('#preview-audio')?.addEventListener('click', () => busy(async () => {
      if (state.audioPlaying) { stopAudio(); render(); return; }
      stopAudio(); state.audioURL = URL.createObjectURL(new Blob([wavFile(state.ir.samples)], { type: 'audio/wav' }));
      state.audio = new Audio(state.audioURL); state.audio.onended = () => { stopAudio(); if (state.page === 'ir') render(); };
      await state.audio.play(); state.audioPlaying = true; render();
    }));
  }
  if (state.page === 'midi') {
    $('#export-log').onclick = () => download('cube-web-capture.jsonl', state.events.map(e => JSON.stringify({ ...e, date: (Date.parse(e.date) - Date.UTC(2001, 0, 1)) / 1000 })).join('\n') + '\n', 'application/x-ndjson');
    $('#clear-log').onclick = () => { state.events = []; renderLog(); };
  }
  if (state.page === 'settings') {
    $('#settings-connect').onclick = manageConnection;
    $('#export-bank').onclick = () => { const b = state.snapshot; if (b) download('cube-bank-read.json', { schemaVersion: 1, profile: PROFILE, identity: 'SINCO-CubeBaby', createdAt: b.date, bytes: Array.from(b.raw) }); };
    $('#reset-simulator').onclick = () => confirmAction('Carregar demonstração?', 'Os três rascunhos locais serão substituídos. A biblioteca será preservada e a conexão USB será encerrada.', async () => {
      temporaryEditor.stop(); await state.session?.disconnect(); state.session = null; state.draft = simulatedBank(); state.sources = ['simulated', 'simulated', 'simulated']; state.dirty = false; persistDraft(); location.hash = 'editor'; render();
    });
    $('#request-storage').onclick = async () => {
      try { const granted = await navigator.storage?.persist?.(); $('#storage-result').textContent = granted ? 'Persistência concedida. Mantenha também cópias exportadas.' : 'Persistência não concedida pelo navegador. Exporte suas cópias.'; } catch (error) { report(error); }
    };
    $('details').ontoggle = async event => {
      if (!event.target.open) return;
      try { const response = await fetch('./THIRD_PARTY_NOTICES.md'); if (!response.ok) throw new Error(); $('#license-copy').textContent = await response.text(); } catch { $('#license-copy').textContent = 'Avisos disponíveis em THIRD_PARTY_NOTICES.md no código-fonte.'; }
    };
  }
}
function currentPreset(name, category = 'Sem categoria', notes = '') {
  const preset = createPreset(name, category, notes, state.draft.slice(state.slot * 16, state.slot * 16 + 16));
  if (state.sources[state.slot] === 'simulated') preset.deviceProfile = 'simulated';
  return preset;
}
function openSave(preset = null) {
  state.editID = preset?.id ?? null;
  const form = $('#save-form');
  form.querySelectorAll('[data-max-graphemes]').forEach(input => input.setCustomValidity(''));
  form.elements.name.value = preset?.name ?? `Rascunho ${'ABC'[state.slot]}`;
  form.elements.category.value = preset?.category ?? 'Sem categoria'; form.elements.notes.value = preset?.notes ?? '';
  $('#save-dialog h2').textContent = preset ? 'Editar metadados' : 'Salvar timbre';
  $('#save-dialog').showModal(); form.elements.name.focus();
}
async function presetAction(action, id) {
  const preset = state.presets.find(p => p.id === id); if (!preset) return;
  if (action === 'export') download('cube-preset.json', { schemaVersion: 1, preset });
  if (action === 'edit') openSave(preset);
  if (action === 'apply') {
    let raw; try { raw = presetBytes(preset); } catch (error) { report(error); return; }
    confirmAction('Abrir no rascunho?', `“${preset.name}” substituirá o rascunho ${'ABC'[state.slot]}. Nenhuma mensagem será enviada ao pedal.`, () => {
      temporaryEditor.stop(); state.draft.set(raw, state.slot * 16); state.sources[state.slot] = preset.deviceProfile === 'simulated' ? 'simulated' : 'file'; state.dirty = true; persistDraft(); location.hash = 'editor'; render(); notify('Preset aberto no rascunho local.', 'success');
    });
  }
  if (action === 'duplicate') await busy(async () => {
    const now = referenceTime(); state.presets = await library.save({ ...preset, id: crypto.randomUUID(), name: truncateText(preset.name, 112) + ' — cópia', createdAt: now, updatedAt: now }); render();
  });
  if (action === 'delete') confirmAction('Excluir timbre local?', `“${preset.name}” será removido da biblioteca deste navegador.`, () => busy(async () => { state.presets = await library.remove(preset.id); render(); notify('Timbre excluído da biblioteca local.'); }));
}
function stopAudio() { state.audio?.pause(); state.audio = null; if (state.audioURL) URL.revokeObjectURL(state.audioURL); state.audioURL = null; state.audioPlaying = false; }
function drawWave() {
  const canvas = $('#waveform'); if (!canvas || !state.ir) return;
  const ratio = devicePixelRatio || 1, width = canvas.clientWidth; canvas.width = width * ratio; canvas.height = 180 * ratio;
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio); ctx.clearRect(0, 0, width, 180);
  ctx.strokeStyle = '#b8b1a4'; ctx.beginPath(); ctx.moveTo(0, 90); ctx.lineTo(width, 90); ctx.stroke();
  const peak = Math.max(.001, ...Array.from(state.ir.samples, Math.abs));
  ctx.strokeStyle = '#b95631'; ctx.lineWidth = 1.2; ctx.beginPath();
  state.ir.samples.forEach((value, i) => { const x = i / 511 * width, y = 90 - value / peak * 76; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
}
function applyBank(bank) {
  state.snapshot = { raw: bytes(bank, 48), date: new Date().toISOString() };
  state.draft = Uint8Array.from(bank); state.sources = ['usb', 'usb', 'usb']; state.dirty = false; persistDraft(); render();
}
function manageConnection() {
  if (state.busy) return;
  if (state.session?.connected) { void busy(async () => { temporaryEditor.stop(); await state.session.disconnect(); state.session = null; render(); notify('Sessão USB encerrada. Rascunhos locais preservados.'); }); return; }
  $('#midi-support').textContent = !isSecureContext ? 'Use HTTPS ou localhost para permitir Web MIDI.' : !('requestMIDIAccess' in navigator) ? 'Web MIDI indisponível. Use Chrome ou Edge desktop; o modo local continua funcionando.' : 'O navegador pedirá acesso MIDI e SysEx. Escolha as portas antes de iniciar.';
  $('#grant-midi').hidden = !isSecureContext || !('requestMIDIAccess' in navigator);
  $('#usb-dialog').showModal(); if (state.midi) populatePorts();
}
function populatePorts() {
  if (!state.midi) return;
  for (const [selector, ports] of [['#midi-input', state.midi.inputs], ['#midi-output', state.midi.outputs]]) {
    const select = $(selector), previous = select.value; select.replaceChildren();
    for (const port of ports.values()) if (port.state !== 'disconnected') { const option = document.createElement('option'); option.value = port.id; option.textContent = `${port.name || 'Sem nome'} · ${port.manufacturer || 'Fabricante desconhecido'}`; select.append(option); }
    if (Array.from(select.options).some(o => o.value === previous)) select.value = previous;
    if (!select.options.length) { const option = document.createElement('option'); option.value = ''; option.textContent = 'Nenhuma porta disponível'; select.append(option); }
  }
  $('#ports').hidden = false; updateConnection();
}
$('#connect').onclick = manageConnection;
$('#grant-midi').onclick = () => busy(async () => {
  try {
    if (!state.midi) { state.midi = await navigator.requestMIDIAccess({ sysex: true }); state.midi.addEventListener('statechange', populatePorts); }
    if (!state.midi.sysexEnabled) throw new Error('Permissão SysEx necessária. Revise a permissão MIDI do site.');
    populatePorts(); $('#midi-support').textContent = 'Permissão concedida. Confira as portas de entrada e saída.';
  } catch (error) { $('#midi-support').textContent = 'Acesso MIDI não concedido. O editor local continua disponível.'; throw error; }
});
$('#refresh-ports').onclick = populatePorts;
$('#midi-input').onchange = $('#midi-output').onchange = updateConnection;
$('#open-session').onclick = () => {
  if (state.busy) return;
  const input = state.midi?.inputs.get($('#midi-input').value), output = state.midi?.outputs.get($('#midi-output').value);
  if (!input || !output) return;
  $('#usb-dialog').close();
  const connect = () => busy(async () => {
    temporaryEditor.stop(); await state.session?.disconnect();
    const session = new PedalSession({ access: state.midi, input, output, log, onDisconnect: reason => { temporaryEditor.stop(`Envio desligado · ${reason}${temporaryEditor.enabled ? " Resultado incerto; fila descartada, nenhum ajuste será repetido automaticamente." : ""}`); log('SYS', [], reason); updateConnection(); notify(reason); } });
    state.session = session;
    const { bank } = await session.connect(); applyBank(bank); notify('Identidade reconhecida e banco lido. Conexão web ainda requer validação no hardware.', 'success');
  });
  if (state.dirty) confirmAction('Carregar banco USB?', 'A conexão identificará o pedal e substituirá os três rascunhos locais pelo banco lido. Salve os timbres antes de continuar.', connect); else void connect();
};
$('#save-form').querySelectorAll('[data-max-graphemes]').forEach(input => {
  input.addEventListener('input', () => {
    const limit = Number(input.dataset.maxGraphemes);
    input.setCustomValidity(textLength(input.value) > limit ? `Use até ${limit} caracteres.` : '');
  });
});
$('#save-form').onsubmit = event => {
  event.preventDefault();
  void busy(async () => {
    const data = new FormData(event.target), existing = state.presets.find(p => p.id === state.editID);
    const preset = existing ? { ...existing, name: data.get('name').trim(), category: data.get('category').trim(), notes: data.get('notes'), updatedAt: referenceTime() } : currentPreset(data.get('name'), data.get('category'), data.get('notes'));
    state.presets = await library.save(preset); $('#save-dialog').close(); render(); notify('Timbre salvo na biblioteca deste navegador.', 'success');
  });
};
document.querySelectorAll('[data-close]').forEach(button => button.onclick = () => button.closest('dialog').close());
$('#confirm-action').onclick = async () => { const action = confirmation; confirmation = null; $('#confirm-dialog').close(); try { await action?.(); } catch (error) { report(error); } };
window.addEventListener('hashchange', () => { $('#notice').hidden = true; render(); });
window.addEventListener('resize', () => { if (state.page === 'ir') drawWave(); });
window.addEventListener('pagehide', () => { temporaryEditor.stop(); stopAudio(); void state.session?.disconnect('Página encerrada. Reconecte manualmente.'); });
async function initialize() {
  try {
    const saved = localStorage.getItem('cube-studio-draft-v1');
    if (saved) { const draft = JSON.parse(saved); state.draft = bytes(draft.bytes, 48); state.sources = Array.from({ length: 3 }, (_, i) => ['simulated', 'usb', 'file'].includes(draft.sources?.[i]) ? draft.sources[i] : 'file'); state.dirty = Boolean(draft.dirty); }
  } catch { storageWarning = 'Rascunho salvo inválido ou indisponível. Uma demonstração foi aberta; a cópia anterior não será sobrescrita até sua próxima edição.'; }
  try { await library.open(); state.presets = await library.list(); } catch (error) { storageWarning = `Biblioteca indisponível: ${error.message} Exporte os rascunhos para preservá-los.`; }
  render(); if (storageWarning) notify(storageWarning, 'error');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* online app remains usable */ });
}
document.querySelectorAll('nav a').forEach(link => {
  link.innerHTML = `${icon(link.dataset.page)}<span class="nav-label">${escape(link.textContent)}</span>`;
});
$('#sidebar-art').innerHTML = waveSketch();
$('.skip').addEventListener('click', event => { event.preventDefault(); $('#main').focus(); });
await initialize();
