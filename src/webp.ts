// Puts single WebP pictures together into one that moves. The browser makes the pictures, the container is a few numbers.
const id = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const u32 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | ((b[o + 3] << 24) >>> 0);
const le = (n: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(n / 256 ** i) & 255);
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The parts of a WebP file that hold the picture itself */
export function parts(b: Uint8Array): { id: string; data: Uint8Array }[] {
  if (id(b, 0) !== 'RIFF' || id(b, 8) !== 'WEBP') throw new Error('not a WebP picture');
  const out = [];
  for (let o = 12; o + 8 <= b.length; ) { const n = u32(b, o + 4) >>> 0; out.push({ id: id(b, o), data: b.subarray(o + 8, o + 8 + n) }); o += 8 + n + (n % 2); }
  return out;
}
function chunk(name: string, ...data: (number[] | Uint8Array)[]): Uint8Array {
  const n = data.reduce((a, d) => a + d.length, 0), out = new Uint8Array(8 + n + (n % 2));
  out.set([...text(name), ...le(n, 4)]);
  let o = 8;
  for (const d of data) out.set(d, o), (o += d.length);
  return out;
}
/** `ms`: how long each picture stands. Plays for ever. */
export function animate(frames: Uint8Array[], w: number, h: number, ms: number): Uint8Array {
  const body = frames.map((f) => {
    const p = parts(f).filter((x) => ['ALPH', 'VP8 ', 'VP8L'].includes(x.id));
    // Each picture replaces the one before; nothing shines through the corners
    return { alpha: p.some((x) => x.id !== 'VP8 '), c: chunk('ANMF', le(0, 3), le(0, 3), le(w - 1, 3), le(h - 1, 3), le(ms, 3), [2], ...p.map((x) => chunk(x.id, x.data))) };
  });
  const all = [chunk('VP8X', [2 | (body.some((b) => b.alpha) ? 16 : 0), 0, 0, 0], le(w - 1, 3), le(h - 1, 3)), chunk('ANIM', [0, 0, 0, 0], le(0, 2)), ...body.map((b) => b.c)];
  const n = all.reduce((a, d) => a + d.length, 4), out = new Uint8Array(8 + n);
  out.set([...text('RIFF'), ...le(n, 4), ...text('WEBP')]);
  let o = 12;
  for (const d of all) out.set(d, o), (o += d.length);
  return out;
}
