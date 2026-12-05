// Protocol facts adapted from the project's audited CubeControl profile (MIT).
// See ../THIRD_PARTY_NOTICES.md and docs/RESEARCH.md. Temporary writes are restricted to documented parameters.
export const PROFILE = '5dc17c7e4edb48a027c1bbfbeb994cb0e4564d97';
export const PARAMETERS = [
  ['type', 'Amplificador', 8], ['gain', 'Gain', 7], ['tone', 'Tone', 15],
  ['reverb', 'Reverb', 15], ['feedback', 'Feedback', 127], ['volume', 'Volume', 127],
  ['time', 'Delay Time', 31], ['mix', 'Delay Mix', 118], ['modulation', 'Modulação', 15],
  ['cabinet', 'Gabinete', 8], ['irSection', 'IR ativo', 1],
  ['delaySection', 'Delay ativo', 1], ['toneSection', 'Amplificador ativo', 1],
].map(([key, label, max], offset) => Object.freeze({ key, label, max, offset }));
export const BLOCKS = [
  { key: 'amp', label: 'AMP', title: 'Amplificador', fields: ['type', 'gain', 'tone', 'volume', 'toneSection'] },
  { key: 'mod', label: 'MOD', title: 'Modulação', fields: ['modulation'] },
  { key: 'delay', label: 'DELAY', title: 'Delay', fields: ['time', 'feedback', 'mix', 'delaySection'] },
  { key: 'reverb', label: 'REVERB', title: 'Reverb', fields: ['reverb'] },
  { key: 'cab', label: 'CAB', title: 'Gabinete', fields: ['cabinet', 'irSection'] },
];
export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export function fromHex(value) {
  if (typeof value !== 'string' || !/^(?:[0-9a-f]{2})*$/i.test(value)) throw new Error('Hexadecimal inválido.');
  return Uint8Array.from(value.match(/../g) || [], b => parseInt(b, 16));
}
export function bytes(value, length) {
  if (!(Array.isArray(value) || value instanceof Uint8Array) || value.length !== length ||
      !Array.from(value).every(b => Number.isInteger(b) && b >= 0 && b <= 255)) throw new Error('Comprimento ou bytes inválidos.');
  return Uint8Array.from(value);
}
export function pack(clear) {
  const result = []; let accumulator = 0, bits = 0;
  for (const byte of clear) {
    accumulator |= byte << bits; bits += 8;
    while (bits >= 7) { result.push(accumulator & 127); accumulator >>>= 7; bits -= 7; }
  }
  if (bits) result.push(accumulator & 127);
  return result;
}
function unpack(encoded) {
  const clear = []; let accumulator = 0, bits = 0;
  for (const b of encoded) {
    if (!Number.isInteger(b) || b < 0 || b > 127) throw new Error('Septeto inválido.');
    accumulator |= b << bits; bits += 7;
    if (bits >= 8) { clear.push(accumulator & 255); accumulator >>>= 8; bits -= 8; }
  }
  if (accumulator || hex(pack(clear)) !== hex(encoded)) throw new Error('Padding inválido.');
  return clear;
}
const le = (value, count) => Array.from({ length: count }, (_, i) => (value >>> (8 * i)) & 255);
const readLE = (data, at, count) => data.slice(at, at + count).reduce((n, b, i) => n + b * 2 ** (i * 8), 0);
const checksum = content => (~content.reduce((s, b) => s + b, 0)) & 255;
function envelope(type, content) {
  return Uint8Array.from([240, ...pack([0, 89, type, ...le(content.length, 3), ...content, checksum(content)]), 247]);
}
export const identityRequest = () => envelope(0x11, []);
export const bankReadRequest = () => memoryRead(5, 0, 48);
function memoryRead(memory, address, length) { return envelope(0x23, [memory, ...le(address, 4), ...le(length, 3)]); }
export function temporaryParameterRequest(slot, key, value) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) throw new Error('Slot inválido.');
  const field = PARAMETERS.find(p => p.key === key);
  if (!field || !Number.isInteger(value) || value < 0 || value > field.max) throw new Error('Valor fora do perfil.');
  return envelope(0x22, [5, ...le(0x80000000 + slot * 16 + field.offset, 4), 1, 0, 0, value]);
}
export function irReadPlan(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 7) throw new Error('Slot IR inválido.');
  const plan = [];
  for (let offset = 0; offset < 4096; offset += 113) {
    const address = 0x69000 + slot * 0x1000 + offset, length = Math.min(113, 4096 - offset);
    plan.push({ address, length, request: memoryRead(0, address, length) });
  }
  return plan;
}
export function decode(raw) {
  if (raw.length < 2 || raw[0] !== 240 || raw.at(-1) !== 247) throw new Error('Delimitadores SysEx inválidos.');
  const clear = unpack(Array.from(raw).slice(1, -1));
  if (clear.length < 7 || clear[0] !== 0 || clear[1] !== 89) throw new Error('Envelope desconhecido.');
  const length = readLE(clear, 3, 3), type = clear[2];
  if (clear.length !== length + 7) throw new Error('Comprimento SysEx inválido.');
  const content = clear.slice(6, 6 + length);
  if (clear.at(-1) !== checksum(content)) throw new Error('Checksum inválido.');
  if (type === 0x11 && content.length) {
    let end = content.findIndex(b => b < 32 || b > 126);
    if (end < 0) end = Math.min(16, content.length);
    return { kind: 'identity', name: String.fromCharCode(...content.slice(0, end)).trimEnd(), metadata: content.slice(end) };
  }
  if (type === 0 && content.length === 1) return { kind: 'ack', value: content[0] };
  if (type === 0x23 && content.length >= 8) {
    const memory = content[0], address = readLE(content, 1, 4), size = readLE(content, 5, 3), data = content.slice(8);
    if (!size || (data.length && data.length !== size)) throw new Error('Resposta de memória incompleta.');
    return { kind: data.length ? 'memory' : 'read', memory, address, length: size, data };
  }
  if (type === 0x23) throw new Error('Cabeçalho de memória incompleto.');
  return { kind: 'unknown', type, content };
}
export function updateParameter(preset, key, value) {
  const result = bytes(preset, 16), field = PARAMETERS.find(p => p.key === key);
  if (!field || !Number.isInteger(value) || value < 0 || value > field.max) throw new Error('Valor fora do perfil.');
  result[field.offset] = value;
  return result;
}
export function decodeIR(sector) {
  const raw = bytes(sector, 4096), view = new DataView(raw.buffer);
  let sanitized = 0;
  const samples = Float32Array.from({ length: 512 }, (_, i) => {
    const value = view.getFloat32(8 + i * 4, true);
    if (Number.isFinite(value)) return value;
    sanitized++; return 0;
  });
  return { samples, raw, sanitized };
}
export function simulatedBank() {
  const a = [0, 3, 8, 4, 32, 64, 12, 40, 0, 1, 1, 1, 1, 0, 0, 0];
  return Uint8Array.from([...a, ...a.map((v, i) => i === 0 ? 2 : v), ...a.map((v, i) => i === 0 ? 5 : v)]);
}
