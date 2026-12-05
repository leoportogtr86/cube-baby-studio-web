// Presentation of the existing single modulation byte; no new device parameter.
// Existing reference mapping: docs/design/UI_STUDY.md and App/ViewModels/PedalBlock.swift.
const effects = {
  chorus: { key: 'chorus', name: 'Chorus', title: 'Chorus', start: 0, end: 6, artIndex: 0, enabled: true },
  phaser: { key: 'phaser', name: 'Phaser', title: 'Phaser', start: 9, end: 15, artIndex: 1, enabled: true },
  off: { key: 'off', name: 'Desligado', title: 'Modulação desligada', start: 7, end: 8, artIndex: 2, enabled: false },
};
export function modulationEffect(raw) {
  const effect = Number.isInteger(raw) && Object.values(effects).find(effect => raw >= effect.start && raw <= effect.end);
  return effect ? { ...effect, raw, variation: effect.enabled ? raw - effect.start : null, supported: true }
    : { key: 'unknown', name: 'Valor desconhecido', title: 'Modulação desconhecida', raw, variation: null, enabled: null, supported: false };
}
export function modulationValue(effectKey, variation) {
  const effect = effects[effectKey];
  if (!effect?.enabled || !Number.isInteger(variation) || variation < 0 || variation > 6) throw new Error('Ajuste de modulação inválido.');
  return effect.start + variation;
}
export function rememberModulation(raw, memory) {
  const effect = modulationEffect(raw);
  if (effect.supported) memory[effect.key] = raw;
}
export function selectModulation(raw, effectKey, memory = {}) {
  const effect = effects[effectKey];
  if (!effect) throw new Error('Efeito de modulação inválido.');
  if (modulationEffect(raw).key === effectKey) return raw; // Preserves both off values, 7 and 8.
  const previous = memory[effectKey];
  return modulationEffect(previous).key === effectKey ? previous : effect.start;
}
