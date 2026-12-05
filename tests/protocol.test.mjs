import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bankReadRequest, decode, decodeIR, fromHex, hex, identityRequest, irReadPlan, pack, simulatedBank, updateParameter, PARAMETERS, BLOCKS } from '../src/protocol.mjs';
const fixture = JSON.parse(await readFile(new URL('./fixtures/upstream-cubecontrol.json', import.meta.url), 'utf8'));
test('identity and bank reads match audited fixtures byte for byte', () => {
  assert.equal(hex(identityRequest()), fixture.messages[0].dataHex); assert.equal(hex(bankReadRequest()), fixture.messages[2].dataHex);
  assert.equal(decode(fromHex(fixture.messages[1].dataHex)).name, 'SINCO-CubeBaby');
  const bank = decode(fromHex(fixture.messages[3].dataHex)); assert.equal(bank.kind, 'memory'); assert.equal(bank.memory, 5); assert.equal(bank.address, 0); assert.equal(bank.data.length, 48);
});
test('rejects corruption, extra septets, invalid framing and seven-bit bytes', () => {
  const frame = identityRequest(); assert.throws(() => decode(frame.slice(1)));
  const high = frame.slice(); high[2] = 128; assert.throws(() => decode(high));
  const corrupt = frame.slice(); corrupt[2] ^= 1; assert.throws(() => decode(corrupt));
  assert.throws(() => decode([...frame.slice(0, -1), 0, 247])); assert.throws(() => fromHex('abc')); assert.throws(() => fromHex('zz'));
});
function message(type, content) { return [240, ...pack([0, 89, type, content.length & 255, content.length >> 8, 0, ...content, (~content.reduce((a, b) => a + b, 0)) & 255]), 247]; }
test('rejects mismatched memory length, retains unknown payload', () => {
  assert.throws(() => decode(message(0x23, [5, 0, 0, 0, 0, 48, 0, 0, 1]))); assert.throws(() => decode(message(0x23, [5])));
  assert.deepEqual(decode(message(0x70, [0, 255, 42])), { kind: 'unknown', type: 0x70, content: [0, 255, 42] });
});
test('field edits preserve unknown bytes and validate range', () => {
  const preset = simulatedBank().slice(0, 16); preset.set([231, 255, 128], 13); preset[4] = 244;
  const updated = updateParameter(preset, 'gain', 7); assert.equal(updated[1], 7); assert.equal(updated[4], 244); assert.deepEqual(Array.from(updated.slice(13)), [231, 255, 128]); assert.equal(preset[1], 3);
  for (const value of [-1, 8, 1.5, NaN]) assert.throws(() => updateParameter(preset, 'gain', value)); assert.throws(() => updateParameter(preset, 'reserved', 0));
});
test('13 controls appear exactly once across five blocks', () => { assert.deepEqual(BLOCKS.flatMap(b => b.fields).sort(), PARAMETERS.map(p => p.key).sort()); });
test('IR plan covers each 4096-byte sector with bounded read requests', () => {
  for (let slot = 0; slot < 8; slot++) {
    let cursor = 0x69000 + slot * 4096;
    for (const chunk of irReadPlan(slot)) { const parsed = decode(chunk.request); assert.equal(parsed.kind, 'read'); assert.equal(parsed.memory, 0); assert.equal(parsed.address, cursor); assert.equal(parsed.length, chunk.length); assert.ok(chunk.length <= 113); cursor += chunk.length; }
    assert.equal(cursor, 0x69000 + (slot + 1) * 4096);
  }
  for (const slot of [-1, 8, 1.5]) assert.throws(() => irReadPlan(slot));
});
test('IR preview sanitizes NaN without changing original sector', () => {
  const sector = new Uint8Array(4096), v = new DataView(sector.buffer); v.setFloat32(8, NaN, true); v.setFloat32(12, .25, true); sector[4095] = 255;
  const result = decodeIR(sector); assert.equal(result.sanitized, 1); assert.equal(result.samples[0], 0); assert.equal(result.samples[1], .25); assert.deepEqual(result.raw, sector); assert.throws(() => decodeIR(new Uint8Array(2056)));
});
