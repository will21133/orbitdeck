// Draws the 1024×1024 app icon (PNG) without any graphics library:
// a glowing star with two orbits and two planets on a dark rounded square.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const N = 1024, SS = 3;
const px = new Uint8Array(N * N * 4);
const inRound = (x, y, r) => { const a = 100, b = 924; if (x < a || x > b || y < a || y > b) return false; const cx = Math.min(Math.max(x, a + r), b - r), cy = Math.min(Math.max(y, a + r), b - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const C = 512, TURN = -0.32;
const flat = (x, y) => { const dx = x - C, dy = y - C; return [dx * Math.cos(TURN) + dy * Math.sin(TURN), -dx * Math.sin(TURN) + dy * Math.cos(TURN)]; };
const spot = (rx, ry, a) => { const x = Math.cos(a) * rx, y = Math.sin(a) * ry; return [C + x * Math.cos(TURN) - y * Math.sin(TURN), C + x * Math.sin(TURN) + y * Math.cos(TURN)]; };
const RINGS = [[218, 88, 7], [336, 138, 8]];
const BODIES = [{ at: spot(336, 138, -0.62), r: 47, c: [134, 211, 198], d: [24, 58, 58] }, { at: spot(218, 88, 2.35), r: 33, c: [255, 135, 82], d: [92, 32, 18] }];
const STAR = 116;
function colour(x, y) {
  let c = mix([22, 27, 38], [7, 9, 13], (y - 100) / 824);
  const d = Math.hypot(x - C, y - C), [u, v] = flat(x, y);
  c = mix(c, [255, 122, 52], 0.62 * Math.exp(-Math.max(0, d - STAR) / 62));
  const ring = (front) => RINGS.forEach(([rx, ry, w]) => { if (v > 0 !== front) return; const e = Math.hypot(u / rx, v / ry), g = Math.hypot(u / rx ** 2, v / ry ** 2) / (e || 1); if (Math.abs(e - 1) / g < w / 2) c = mix(c, [236, 228, 210], front ? 0.95 : 0.45); });
  ring(false);
  if (d < STAR) c = mix([255, 246, 222], [255, 150, 62], (d / STAR) ** 2.2);
  ring(true);
  for (const b of BODIES) { const q = Math.hypot(x - b.at[0], y - b.at[1]); if (q < b.r + 9) c = [9, 12, 17]; if (q < b.r) { const l = Math.hypot(C - b.at[0], C - b.at[1]); c = mix(b.d, b.c, 0.62 + (0.75 * ((x - b.at[0]) * (C - b.at[0]) + (y - b.at[1]) * (C - b.at[1]))) / (l * b.r)); } }
  return c;
}
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let n = 0;
  const sum = [0, 0, 0];
  for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) { const X = x + (sx + 0.5) / SS, Y = y + (sy + 0.5) / SS; if (!inRound(X, Y, 190)) continue; n++; colour(X, Y).forEach((c, i) => (sum[i] += c)); }
  if (n) px.set([...sum.map((c) => Math.round(c / n)), Math.round((255 * n) / (SS * SS))], (y * N + x) * 4);
}
const crc = (buf) => { let c, tb = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; } let r = 0xffffffff; for (const b of buf) r = tb[(r ^ b) & 0xff] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const raw = Buffer.alloc(N * (N * 4 + 1));
for (let y = 0; y < N; y++) Buffer.from(px.buffer, y * N * 4, N * 4).copy(raw, y * (N * 4 + 1) + 1);
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
writeFileSync(process.argv[2] ?? 'icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
