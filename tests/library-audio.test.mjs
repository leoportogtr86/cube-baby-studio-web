import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreset, parseDocument, presetBytes, toBase64 } from '../src/library.mjs';
import { PROFILE, simulatedBank } from '../src/protocol.mjs';
import { convertIR, parseWAV, wavFile } from '../src/audio.mjs';
test('native JSON uses Foundation dates, offset keys and Base64', () => {
  const raw = simulatedBank().slice(0, 16); raw[15] = 222; const preset = createPreset('  Meu timbre  ', 'Rock', 'Anotação', raw);
  assert.equal(preset.name, 'Meu timbre'); assert.equal(preset.deviceProfile, PROFILE); assert.equal(preset.parameters['1'], 3); assert.ok(Math.abs(preset.createdAt - (Date.now() - Date.UTC(2001, 0, 1)) / 1000) < 1);
  assert.deepEqual(presetBytes(parseDocument(JSON.stringify({ schemaVersion: 1, preset }))[0]), raw);
});
test('unknown fields and profiles roundtrip without applying to device draft', () => {
  const preset = { ...createPreset('Future', '', '', simulatedBank().slice(0, 16)), deviceProfile: 'future', extra: { bytes: [128, 255] } };
  const result = parseDocument(JSON.stringify({ schemaVersion: 1, presets: [preset] }))[0]; assert.deepEqual(result, preset); assert.throws(() => presetBytes(result));
});
test('invalid versions, duplicate IDs, malformed payloads fail import', () => {
  const preset = createPreset('A', '', '', simulatedBank().slice(0, 16));
  assert.throws(() => parseDocument(JSON.stringify({ schemaVersion: 2, presets: [preset] }))); assert.throws(() => parseDocument(JSON.stringify({ schemaVersion: 1, presets: [preset, preset] })));
  for (const bad of [{ name: '' }, { createdAt: '2026' }, { devicePayload: '??' }, { parameters: { gain: '4' } }, { id: '<script>' }]) assert.throws(() => parseDocument(JSON.stringify({ schemaVersion: 1, preset: { ...preset, ...bad } })));
  assert.throws(() => presetBytes({ ...preset, devicePayload: toBase64([1, 2, 3]) }));
});
test('Float32 WAV roundtrip preserves impulse with 512 sample zero-padded output', () => {
  const samples = Float32Array.of(1, -.5, .25, 0), wav = parseWAV(wavFile(samples)); assert.equal(wav.rate, 48000); assert.equal(wav.channels, 1); assert.deepEqual(wav.samples, samples);
  const prepared = convertIR(wav.samples, wav.rate); assert.equal(prepared.length, 512); for (let i = 0; i < samples.length; i++) assert.ok(Math.abs(prepared[i] - samples[i]) < 1e-6); assert.ok(prepared.slice(4).every(v => v === 0));
});
test('downsampling preserves bass and attenuates aliases', () => {
  const rate = 96000, wave = f => Float32Array.from({ length: 4096 }, (_, i) => Math.sin(2 * Math.PI * f * i / rate));
  const rms = a => Math.sqrt(a.slice(32).reduce((s, v) => s + v * v, 0) / (a.length - 32));
  const low = rms(convertIR(wave(1000), rate)), high = rms(convertIR(wave(35000), rate)); assert.ok(low > .65 && low < .75); assert.ok(high < .03);
});
test('WAV parser rejects truncation, unsupported formats and nonfinite audio', () => {
  assert.throws(() => parseWAV(new ArrayBuffer(44))); const wav = wavFile(Float32Array.of(.5)); assert.throws(() => parseWAV(wav.slice(0, -1)));
  const bad = wav.slice(0); new DataView(bad).setUint16(20, 6, true); assert.throws(() => parseWAV(bad)); assert.throws(() => parseWAV(wavFile(Float32Array.of(NaN)))); assert.throws(() => convertIR(Float32Array.of(Infinity), 48000));
});
test('native grapheme limits allow emoji and combined accents without splitting names', async () => {
  const { textLength, truncateText, validatePreset } = await import('../src/library.mjs');
  const name = '🎸'.repeat(120), category = '🎛️'.repeat(80), notes = 'e\u0301'.repeat(10000);
  const preset = createPreset(name, category, notes, simulatedBank().slice(0, 16));
  preset.parameters['e\u0301'.repeat(100)] = .5;
  assert.doesNotThrow(() => validatePreset(preset));
  assert.equal(textLength(name), 120); assert.equal(textLength(category), 80); assert.equal(textLength(notes), 10000);
  assert.equal(truncateText('👨‍👩‍👧‍👦'.repeat(120), 112), '👨‍👩‍👧‍👦'.repeat(112));
  assert.doesNotThrow(() => validatePreset({ ...preset, name: truncateText(name, 112) + ' — cópia' }));
  for (const bad of [{ name: name + 'x' }, { category: category + 'x' }, { notes: notes + 'x' }, { parameters: { ['e\u0301'.repeat(101)]: .5 } }]) assert.throws(() => validatePreset({ ...preset, ...bad }));
});
