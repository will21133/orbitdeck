// Runs in a browser without a window and draws the card with the same picture as the app.
import b400 from '@fontsource/b612/files/b612-latin-400-normal.woff2?inline';
import b700 from '@fontsource/b612/files/b612-latin-700-normal.woff2?inline';
import mono from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?inline';
import { StarSystem, type World } from '../src/system.ts';
import { themeOf } from '../src/themes.ts';
import { setLang, type Lang } from '../src/i18n.ts';
import { fleet, lately, type Account } from '../src/github.ts';
import { sign } from '../src/poster.ts';
import { animate } from '../src/webp.ts';

export interface Wish { world: World; theme: string; lang: Lang; seconds: number; fps: number; quality: number }
const W = 880, H = 440, ROUND = 12;
const base64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const file = async (c: HTMLCanvasElement, type: string, q?: number) => new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), type, q))).arrayBuffer());

async function make(a: Account, o: Wish) {
  setLang(o.lang);
  await Promise.all(([['B612', b400, '400'], ['B612', b700, '700'], ['JetBrains Mono', mono, '400']] as const).map(async ([n, u, weight]) => document.fonts.add(await new FontFace(n, `url(${u})`, { weight }).load())));
  const T = themeOf(o.theme), f = fleet(a, Date.now(), lately), c = document.createElement('canvas'), s = new StarSystem(c, T);
  if (!c.getContext('webgl')) throw new Error('This browser cannot draw (no WebGL).');
  s.world = o.world;
  s.edge = [0, W];
  s.tilt = 0.4;
  s.resize(W, H);
  s.place({ cx: W * 0.51, cy: H * (o.world === 'city' ? 0.42 : o.world === 'abyss' ? 0.44 : 0.47), scale: o.world === 'stars' ? 0.755 : 0.78 }, true);
  let t = 0;
  const step = (ms: number) => s.tick((t += ms), 1000 / ms);
  step(1);
  s.ignite();
  s.feed(f.stats);
  s.crew(f.crew);
  // Until everything has its size and every name its place
  for (let i = 0; i < 90; i++) step(100);
  const out = document.createElement('canvas'), g = out.getContext('2d')!;
  const paint = () => {
    out.width = W;
    out.height = H;
    g.beginPath();
    g.roundRect(0, 0, W, H, ROUND);
    g.clip();
    g.drawImage(c, 0, 0, W, H);
  };
  const ms = Math.round(1000 / o.fps), n = Math.round(o.seconds * o.fps), soft = Math.round(o.fps * 1.2);
  // The end melts into the beginning, so that nothing jumps when it starts again
  const lead: HTMLCanvasElement[] = [], frames: Uint8Array[] = [];
  let still: Uint8Array | null = null;
  for (let i = 0; i < n + soft; i++) {
    step(ms);
    paint();
    if (i < soft) { const k = document.createElement('canvas'); k.width = W; k.height = H; k.getContext('2d')!.drawImage(out, 0, 0); lead.push(k); continue; }
    if (i >= n) g.globalAlpha = (i - n + 1) / (soft + 1), g.drawImage(lead[i - n], 0, 0), (g.globalAlpha = 1);
    sign(out, W, H, T, a, f, 1.18);
    if (!still) still = await file(out, 'image/png');
    frames.push(await file(out, 'image/webp', o.quality));
  }
  return { moving: base64(animate(frames, W, H, ms)), still: base64(still!), frames: frames.length, planets: f.stats.apps.length, ships: f.crew.length };
}
Object.assign(globalThis, { make });
