import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TemporaryEditor } from '../src/temporary-editor.mjs';
const delay = ms => new Promise(r => setTimeout(r, ms));
test('slider coalesces latest value; mode and slot changes drop queued edits', async () => {
  const sent = [], session = { setLiveSlot() {}, async writeTemporary(...args) { sent.push(args); return { value: 0 }; } };
  const editor = new TemporaryEditor();
  editor.change(0, 'gain', 1); await delay(120); assert.equal(sent.length, 0);
  editor.enable(session, 0); for (let v = 1; v <= 7; v++) editor.change(0, 'gain', v);
  editor.change(1, 'gain', 2); await delay(140);
  assert.deepEqual(sent, [[0, 'gain', 7]]);
  editor.change(0, 'gain', 1); editor.stop(); await delay(120); assert.equal(sent.length, 1);
});
test('uncertain send clears remaining edits without retry', async () => {
  const sent = [], statuses = [], editor = new TemporaryEditor(s => statuses.push(s));
  editor.enable({ setLiveSlot() {}, async writeTemporary(...args) { sent.push(args); throw new Error('timeout'); } }, 0);
  editor.change(0, 'gain', 2); editor.change(0, 'volume', 40); await delay(150);
  assert.equal(sent.length, 1); assert.equal(editor.enabled, false); assert.match(statuses.at(-1), /incerto/);
});
