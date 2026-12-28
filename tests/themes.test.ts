import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rgb, THEMES } from '../src/themes.ts';
const light = (h: string) => { const [r, g, b] = rgb(h).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test('every look can be read', () => {
  for (const t of THEMES) {
    for (const k of ['ink', 'dim', 'hot', 'cool', 'warn'] as const) assert.ok(contrast(t[k], t.bg) >= 4.5, `${t.id} ${k} ${contrast(t[k], t.bg).toFixed(1)}`);
    assert.equal(t.ansi.length, 16);
    // 0 and 8 are meant to be dark
    t.ansi.forEach((c, i) => i % 8 && assert.ok(contrast(c, t.bg) >= 4.5, `${t.id} ansi ${i} ${contrast(c, t.bg).toFixed(1)}`));
  }
});
test('AI tools are offered the looks and worlds that exist', () => {
  const link = readFileSync(new URL('../src-tauri/src/link.rs', import.meta.url), 'utf8');
  const deck = readFileSync(new URL('../src-tauri/src/deck.rs', import.meta.url), 'utf8');
  const worlds = readFileSync(new URL('../src/system.ts', import.meta.url), 'utf8').match(/WORLDS: World\[\] = \[(.+?)\]/)![1].replaceAll("'", '"');
  const looks = THEMES.map((t) => `"${t.id}"`).join(', ');
  for (const f of [link, deck]) assert.ok(f.includes(`[${worlds}]`) && f.includes(`[${looks}]`));
});
