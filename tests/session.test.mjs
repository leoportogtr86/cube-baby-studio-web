import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReadOnlySession } from '../src/session.mjs';
import { decode, pack, simulatedBank, temporaryParameterRequest, hex } from '../src/protocol.mjs';
function response(type, content) { return Uint8Array.from([240, ...pack([0, 89, type, content.length & 255, content.length >> 8, 0, ...content, (~content.reduce((a, b) => a + b, 0)) & 255]), 247]); }
function memory(request, data) { const le = (n, count) => Array.from({ length: count }, (_, i) => n >>> (i * 8) & 255); return response(0x23, [request.memory, ...le(request.address, 4), ...le(data.length, 3), ...data]); }
function setup({ name = 'SINCO-CubeBaby', ignore = false, timeout = 150 } = {}) {
  const access = new EventTarget(), sent = [], input = { state: 'connected', onmidimessage: null, async open() {}, async close() {} };
  let responder = req => { if (ignore) return; if (req.kind === 'unknown' && req.type === 0x11) return response(0x11, [...new TextEncoder().encode(name), 0]); if (req.kind === 'read') return memory(req, req.memory === 5 ? Array.from(simulatedBank()) : Array(req.length).fill(0)); };
  const output = { state: 'connected', async open() {}, async close() {}, send(raw) { const req = decode(raw); sent.push(req); const answer = responder(req); if (answer) queueMicrotask(() => input.onmidimessage?.({ data: answer })); } };
  return { session: new ReadOnlySession({ access, input, output, timeout }), input, output, access, sent, setResponder: fn => responder = fn };
}
test('connection, bank and full IR use only identity and bounded reads', async () => {
  const f = setup(), { bank } = await f.session.connect(); assert.deepEqual(bank, simulatedBank()); assert.ok(f.session.connected);
  const ir = await f.session.readIR(0); assert.equal(ir.length, 4096); assert.ok(f.sent.every(m => (m.kind === 'unknown' && m.type === 0x11) || m.kind === 'read'));
  assert.equal(f.sent.filter(m => m.kind === 'read' && m.memory === 0).reduce((s, m) => s + m.length, 0), 4096); await f.session.disconnect(); assert.equal(f.session.connected, false);
});
test('unknown identity stops before memory commands', async () => { const f = setup({ name: 'OtherPedal' }); await assert.rejects(f.session.connect(), /Identidade não suportada/); assert.equal(f.sent.length, 1); assert.equal(f.session.connected, false); });
test('timeout invalidates session without retry or accepting late responses', async () => {
  const f = setup({ ignore: true, timeout: 10 }); await assert.rejects(f.session.connect(), /não respondeu/); assert.equal(f.sent.length, 1); assert.equal(f.session.connected, false); await assert.rejects(f.session.readBank(), /Reconecte/); assert.equal(f.sent.length, 1); assert.equal(f.input.onmidimessage, null);
});
test('mismatched memory address cannot satisfy bank request', async () => {
  const f = setup({ timeout: 10 }); await f.session.connect(); f.setResponder(req => req.kind === 'unknown' ? response(0x11, [...new TextEncoder().encode('SINCO-CubeBaby'), 0]) : memory({ ...req, address: 16 }, Array.from(simulatedBank())));
  await assert.rejects(f.session.readBank(), /não respondeu/); assert.equal(f.session.connected, false);
});
test('concurrent calls fail busy and removal rejects in-flight request', async () => {
  const f = setup(); await f.session.connect(); f.setResponder(() => undefined); const pending = f.session.readBank(), rejected = assert.rejects(pending, /removido/); await assert.rejects(f.session.readIR(0), /Aguarde/); f.input.state = 'disconnected'; f.access.dispatchEvent(new Event('statechange')); await rejected; assert.equal(f.session.connected, false);
});
test('disconnect during handshake pacing prevents memory read', async () => {
  const f = setup(), promise = f.session.connect(), rejected = assert.rejects(promise, /encerrada/); await new Promise(resolve => setTimeout(resolve, 10)); await f.session.disconnect(); await rejected; assert.equal(f.sent.length, 1);
});

test('RAM edits require opt-in, reidentify each send and preserve raw ACK', async () => {
  const f = setup(); await f.session.connect();
  await assert.rejects(f.session.writeTemporary(0, 'gain', 4), /desativado/);
  f.session.setLiveSlot(0);
  const normal = req => req.kind === 'unknown' && req.type === 0x11 ? response(0x11, [...new TextEncoder().encode('SINCO-CubeBaby'), 0]) : response(0, [3]);
  f.setResponder(normal);
  const before = f.sent.length;
  assert.equal((await f.session.writeTemporary(0, 'gain', 4)).value, 3);
  assert.equal((await f.session.writeTemporary(0, 'gain', 5)).value, 3);
  assert.deepEqual(f.sent.slice(before).map(m => m.type), [0x11, 0x22, 0x11, 0x22]);
  assert.deepEqual(f.sent[before + 1].content, [5, 1, 0, 0, 128, 1, 0, 0, 4]);
  await assert.rejects(f.session.writeTemporary(1, 'gain', 4), /desativado/);
  await assert.rejects(f.session.writeTemporary(0, 'gain', 8), /fora/);
  assert.equal(f.sent.length, before + 4); await f.session.disconnect();
});
test('turning off during handshake sends no parameter; ACK timeout never retries', async () => {
  const f = setup(); await f.session.connect(); f.session.setLiveSlot(0);
  const operation = f.session.writeTemporary(0, 'gain', 4), rejected = assert.rejects(operation, /desativado/);
  await new Promise(r => setTimeout(r, 10)); f.session.setLiveSlot(null); await rejected;
  assert.equal(f.sent.filter(m => m.type === 0x22).length, 0);
  const g = setup({ timeout: 10 }); await g.session.connect(); g.session.setLiveSlot(0);
  g.setResponder(req => req.type === 0x11 ? response(0x11, [...new TextEncoder().encode('SINCO-CubeBaby'), 0]) : undefined);
  await assert.rejects(g.session.writeTemporary(0, 'gain', 4), /não respondeu/);
  assert.equal(g.sent.filter(m => m.type === 0x22).length, 1); assert.equal(g.session.connected, false);
});
test('temporary encoder rejects unknown fields, ROM slots and out-of-range values', () => {
  for (const args of [[-1,'gain',0],[3,'gain',0],[0,'unknown',0],[0,'gain',8],[0,'gain',1.2]]) assert.throws(() => temporaryParameterRequest(...args));
  assert.equal(hex(temporaryParameterRequest(0, 'gain', 5)), 'f000320949000040020100000018000000056601f7');
});
