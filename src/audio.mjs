// Bounded RIFF/WAVE PCM decoder and deterministic offline mono converter.
export function parseWAV(buffer) {
  const view = new DataView(buffer), text = (at, n) => String.fromCharCode(...new Uint8Array(buffer, at, n));
  if (buffer.byteLength < 44 || buffer.byteLength > 20 * 1024 * 1024 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error('Selecione um WAV RIFF PCM ou Float32 de até 20 MB.');
  const end = view.getUint32(4, true) + 8;
  if (end > buffer.byteLength || end < 12) throw new Error('WAV truncado.');
  let format, data;
  for (let offset = 12; offset + 8 <= end;) {
    const id = text(offset, 4), size = view.getUint32(offset + 4, true), start = offset + 8;
    if (start + size > end) throw new Error('Chunk WAV truncado.');
    if (id === 'fmt ') {
      if (size < 16) throw new Error('Formato WAV incompleto.');
      format = { encoding: view.getUint16(start, true), channels: view.getUint16(start + 2, true), rate: view.getUint32(start + 4, true), align: view.getUint16(start + 12, true), bits: view.getUint16(start + 14, true) };
    }
    if (id === 'data') data = { start, size };
    offset = start + size + (size % 2);
  }
  if (!format || !data) throw new Error('WAV sem formato ou amostras.');
  const { encoding, channels, rate, align, bits } = format;
  if (![1, 3].includes(encoding) || ![1, 2].includes(channels) || rate < 8000 || rate > 384000 || ![8, 16, 24, 32].includes(bits) || (encoding === 3 && bits !== 32) || align !== channels * bits / 8 || data.size % align || !data.size) throw new Error('Use WAV mono/estéreo PCM 8/16/24/32 bits ou Float32.');
  const samples = new Float32Array(data.size / align);
  for (let i = 0; i < samples.length; i++) {
    let value = 0;
    for (let ch = 0; ch < channels; ch++) {
      const at = data.start + i * align + ch * bits / 8;
      let sample;
      if (encoding === 3) sample = view.getFloat32(at, true);
      else if (bits === 8) sample = (view.getUint8(at) - 128) / 128;
      else if (bits === 16) sample = view.getInt16(at, true) / 32768;
      else if (bits === 24) { const n = view.getUint8(at) | view.getUint8(at + 1) << 8 | view.getUint8(at + 2) << 16; sample = (n & 0x800000 ? n - 0x1000000 : n) / 8388608; }
      else sample = view.getInt32(at, true) / 2147483648;
      if (!Number.isFinite(sample)) throw new Error('WAV contém NaN ou infinito.');
      value += sample / channels;
    }
    samples[i] = value;
  }
  return { samples, rate, channels, bits };
}
export function convertIR(samples, sourceRate) {
  if (!samples.length || !samples.every(Number.isFinite) || !Number.isFinite(sourceRate) || sourceRate < 8000 || sourceRate > 384000) throw new Error('Áudio inválido.');
  // Windowed sinc with a low-pass cutoff for downsampling. Not AVFoundation parity.
  const output = new Float32Array(512), cutoff = Math.min(1, 48000 / sourceRate), radius = Math.ceil(24 / cutoff);
  for (let i = 0; i < output.length; i++) {
    const position = i * sourceRate / 48000; if (position >= samples.length) continue;
    let sum = 0, weights = 0;
    for (let j = Math.ceil(position - radius); j <= Math.floor(position + radius); j++) {
      const distance = position - j;
      const x = Math.PI * distance * cutoff;
      const weight = (Math.abs(x) < 1e-10 ? 1 : Math.sin(x) / x) * (0.5 + 0.5 * Math.cos(Math.PI * distance / radius)) * cutoff;
      if (j >= 0 && j < samples.length) sum += samples[j] * weight;
      // Zero extension preserves leading/trailing transient semantics.
      weights += weight;
    }
    output[i] = weights ? sum / weights : 0;
  }
  return output;
}
export function wavFile(samples, rate = 48000) {
  const buffer = new ArrayBuffer(44 + samples.length * 4), v = new DataView(buffer);
  const writeText = (at, value) => Array.from(value).forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  writeText(0, 'RIFF'); v.setUint32(4, buffer.byteLength - 8, true); writeText(8, 'WAVE'); writeText(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 32, true); writeText(36, 'data'); v.setUint32(40, samples.length * 4, true);
  samples.forEach((sample, i) => v.setFloat32(44 + i * 4, sample, true));
  return buffer;
}
