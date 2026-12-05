import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulationEffect, modulationValue, rememberModulation, selectModulation } from '../src/modulation.mjs';

test('all modulation bytes select documented effect and art without invented ranges', () => {
  for (let raw = 0; raw <= 15; raw++) {
    const effect = modulationEffect(raw);
    assert.equal(effect.key, raw <= 6 ? 'chorus' : raw <= 8 ? 'off' : 'phaser');
    assert.equal(effect.artIndex, raw <= 6 ? 0 : raw <= 8 ? 2 : 1);
    assert.equal(effect.raw, raw);
    if (effect.enabled) assert.equal(modulationValue(effect.key, effect.variation), raw);
  }
  for (const raw of [-1, 16, 255, 1.5, NaN]) assert.equal(modulationEffect(raw).key, 'unknown');
});
test('effect selection preserves both off values and remembers each effect adjustment', () => {
  const memory = {};
  for (const value of [6, 8, 14]) rememberModulation(value, memory);
  assert.equal(selectModulation(8, 'off', memory), 8);
  assert.equal(selectModulation(7, 'off', memory), 7);
  assert.equal(selectModulation(8, 'chorus', memory), 6);
  assert.equal(selectModulation(6, 'phaser', memory), 14);
  assert.equal(selectModulation(14, 'off', memory), 8);
  assert.equal(selectModulation(255, 'chorus'), 0);
  assert.equal(selectModulation(255, 'phaser'), 9);
  assert.throws(() => selectModulation(0, 'flanger'));
  assert.throws(() => modulationValue('off', 0));
  assert.throws(() => modulationValue('chorus', 7));
});
