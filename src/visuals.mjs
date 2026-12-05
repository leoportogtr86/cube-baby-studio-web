// Small code-native UI glyphs. Pedal and library illustrations are raster assets.
const paths = {
  editor: '<path d="M7 5.5 23 5l1 23-18 .5Z"/><path d="M10 5V2m10 3V2"/><circle cx="11" cy="11" r="1.7"/><circle cx="20" cy="11" r="1.7"/><circle cx="15.5" cy="22" r="2.7"/>',
  library: '<path d="M3 8h7v21H3Zm9-5 7 .3-.5 25H12Zm9 5 5-1 5 21-5 1Z"/><path d="M5 13h3m6-4h3m7 4 3-.6M2 29h29"/>',
  ir: '<path d="M2 26h29M3 22c3 0 3-12 6-12s2 9 4 9 3-16 5-16 3 20 5 20 2-7 4-7 2 6 4 6"/>',
  nam: '<path d="M8 4h16l4 5v21H5V5Z"/><path d="m8 21 3-4 3 8 4-13 3 8 4-2M10 8h9"/>',
  midi: '<path d="M30 16a14 14 0 1 1-28 .2A14 14 0 0 1 30 16Z"/><circle cx="8" cy="17" r="1.3"/><circle cx="12" cy="23" r="1.3"/><circle cx="20" cy="23" r="1.3"/><circle cx="24" cy="17" r="1.3"/><circle cx="16" cy="14" r="1.3"/>',
  settings: '<path d="m12 3 7 .2.6 4 3 1.5 3.7-1.5 3.2 5.7-3.1 2.8.1 3.5 3.2 2.3-3.6 5.6-3.8-1.4-3 1.6-.8 3.7-6.6-.1-.7-4-3-1.6L4 27l-3-5.8 3.1-2.6-.1-3.2L1 13l3.3-5.5L8 8.8l3.2-1.7Z"/><circle cx="15.4" cy="17" r="5.3"/>',
};
export function icon(name, className = '') {
  return `<svg class="ui-icon ${className}" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.editor}</svg>`;
}
export function star() {
  return '<svg class="heading-star" viewBox="0 0 90 90" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M44 45 26 7m19 38L59 2M45 46l39-22M45 45l43 13M44 45l23 38M45 46 39 89M44 45 9 76M44 45 2 42"/></svg>';
}
export function dial(value, max) {
  const angle = -140 + 280 * Math.min(value, max) / max;
  return `<span class="dial" style="--dial-angle:${angle}deg" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><g stroke="currentColor" stroke-width="1.15" stroke-linecap="round"><path d="m8 35-3 2m2-13H3m6-12L6 9m12-3-1-3m13 3 1-3m9 9 3-3m-1 15h3m-6 11 3 2"/><path d="M40 24c.5 9-7 16.7-16 16.3C15 41 6.8 33 7.5 24 7 15 14 7.2 24 7.5 34 7 40.8 15 40 24Z" fill="currentColor"/><circle cx="24" cy="24" r="13.2" stroke="var(--paper)" stroke-opacity=".35"/></g><path class="dial-needle" d="M24 24V12" stroke="var(--paper)" stroke-width="2.1" stroke-linecap="round"/></svg></span>`;
}
export function cables() {
  return '<svg class="patch-cables" viewBox="0 0 1000 150" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M135 16c1 122 119 125 120 0M335 16c-1 118 120 122 120 0M535 16c2 123 117 119 120 0M735 16c1 123 118 124 120 0"/><path d="M136 16c0 119 116 122 117 0M336 16c0 115 117 119 117 0M536 16c0 120 115 115 117 0M736 16c-1 119 116 120 117 0" stroke-width=".7" opacity=".5"/></g></svg>';
}
export function waveSketch() {
  return '<svg class="wave-sketch" viewBox="0 0 200 70" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M1 51c25 0 29-49 49-49s33 65 53 64S137 8 157 12s26 43 42 40M1 58c27 0 35-43 53-43s30 48 49 48 36-33 54-33 27 22 43 22M2 54c31 0 36-29 54-28s30 31 47 31 35-15 52-14 28 10 44 11"/></svg>';
}
