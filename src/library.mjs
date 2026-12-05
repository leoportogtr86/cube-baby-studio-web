import { bytes, PARAMETERS, PROFILE } from './protocol.mjs';
export const MAX_BYTES = 20 * 1024 * 1024;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
// Swift String.count also counts extended grapheme clusters, not UTF-16 units.
export function textLength(value) {
  let count = 0;
  for (const _ of segmenter.segment(value)) count++;
  return count;
}
export function truncateText(value, limit) {
  let result = '', count = 0;
  for (const { segment } of segmenter.segment(value)) {
    if (count++ >= limit) break;
    result += segment;
  }
  return result;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const referenceTime = () => (Date.now() - Date.UTC(2001, 0, 1)) / 1000;
export const toBase64 = data => btoa(Array.from(data, b => String.fromCharCode(b)).join(''));
export function fromBase64(value) {
  if (typeof value !== 'string' || value.length > 1400000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Payload Base64 inválido.');
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}
export function validatePreset(p) {
  if (!p || !UUID.test(p.id) || typeof p.name !== 'string' || !p.name.trim() || textLength(p.name) > 120 ||
      typeof p.category !== 'string' || textLength(p.category) > 80 || typeof p.notes !== 'string' || textLength(p.notes) > 10000 ||
      !Number.isFinite(p.createdAt) || !Number.isFinite(p.updatedAt) || !p.parameters || typeof p.parameters !== 'object' || Array.isArray(p.parameters)) throw new Error('Preset inválido. Confira nome, metadados e datas.');
  const entries = Object.entries(p.parameters);
  if (entries.length > 256 || entries.some(([k, v]) => !k || textLength(k) > 100 || !Number.isFinite(v))) throw new Error('Parâmetros locais inválidos.');
  if (p.devicePayload != null && fromBase64(p.devicePayload).length > 1024 * 1024) throw new Error('Payload muito grande.');
  if (p.deviceProfile != null && (typeof p.deviceProfile !== 'string' || textLength(p.deviceProfile) > 200)) throw new Error('Perfil inválido.');
  return p;
}
export function parseDocument(text) {
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('O arquivo excede 20 MB.');
  const doc = JSON.parse(text);
  if (!doc || doc.schemaVersion !== 1) throw new Error('Versão de arquivo não suportada.');
  const presets = doc.presets ?? (doc.preset ? [doc.preset] : null);
  if (!Array.isArray(presets) || presets.length > 10000) throw new Error('Biblioteca inválida.');
  presets.forEach(validatePreset);
  if (new Set(presets.map(p => p.id.toLowerCase())).size !== presets.length) throw new Error('IDs duplicados no arquivo.');
  return presets;
}
export function createPreset(name, category, notes, raw) {
  const payload = bytes(raw, 16), now = referenceTime();
  return validatePreset({ id: crypto.randomUUID(), name: name.trim(), category: category.trim(), notes,
    createdAt: now, updatedAt: now,
    parameters: Object.fromEntries(PARAMETERS.map(p => [String(p.offset), payload[p.offset]])),
    devicePayload: toBase64(payload), deviceProfile: PROFILE });
}
export function presetBytes(preset) {
  validatePreset(preset);
  // Native app uses the same reference profile under this identifier.
  if (preset.deviceProfile !== PROFILE && preset.deviceProfile !== 'simulated') throw new Error('Perfil sem suporte para aplicar ao rascunho. O arquivo pode ser preservado e exportado.');
  if (!preset.devicePayload) throw new Error('O preset não contém os 16 bytes do dispositivo.');
  return bytes(fromBase64(preset.devicePayload), 16);
}
export class Library {
  #db;
  async open() {
    this.#db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('CubeBabyStudioWeb', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('documents');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Feche outras abas para abrir a biblioteca.'));
    });
    return this;
  }
  async list() {
    const doc = await this.#transaction('readonly', store => store.get('library'));
    return doc === undefined ? [] : parseDocument(JSON.stringify(doc));
  }
  async #transaction(mode, operation) {
    if (!this.#db) throw new Error('Armazenamento indisponível. Use exportação para guardar seu rascunho.');
    return new Promise((resolve, reject) => {
      const tx = this.#db.transaction('documents', mode), request = operation(tx.objectStore('documents'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || request.error);
      tx.onabort = () => reject(tx.error || new Error('Não foi possível salvar a biblioteca.'));
    });
  }
  async mutate(transform) {
    // Read/modify/write in one IndexedDB transaction, including across tabs.
    if (!this.#db) throw new Error('Armazenamento indisponível.');
    return new Promise((resolve, reject) => {
      const tx = this.#db.transaction('documents', 'readwrite'), store = tx.objectStore('documents'), request = store.get('library');
      let result, failure;
      request.onsuccess = () => {
        try {
          const current = request.result === undefined ? [] : parseDocument(JSON.stringify(request.result));
          result = transform(structuredClone(current));
          const doc = { schemaVersion: 1, presets: result };
          parseDocument(JSON.stringify(doc)); store.put(doc, 'library');
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('Falha ao salvar.'));
    });
  }
  save(preset) { validatePreset(preset); return this.mutate(list => [...list.filter(p => p.id !== preset.id), preset]); }
  remove(id) { return this.mutate(list => list.filter(p => p.id !== id)); }
  import(text) {
    const incoming = parseDocument(text).map(p => ({ ...p, id: crypto.randomUUID(), updatedAt: referenceTime() }));
    return this.mutate(list => [...list, ...incoming]);
  }
}
