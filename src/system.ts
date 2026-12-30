// The living picture. Everything in it stands for something real, in three worlds:
//            stars                abyss                 city
// processor  the star             light from above      the sun behind the skyline
// programs   planets              jellyfish             towers            (size: memory, glow: processor)
// helpers    moons
// others     a belt of rocks      a swarm of fish       low houses
// network    light in and out     bubbles and snow      traffic
// AI agents  ships                submarines            flying cars
//
// All of it, names and moving instruments included, is one picture: the system has to put together only one layer, and only as often as it is drawn.
import type { Agent, App, Stats } from './types.ts';
import { rgb, type Theme } from './themes.ts';
import { Labels, type Label } from './labels.ts';
import { BLIT, CRAFT, DEEP, DOTS, FLAT, JELLY, NEBULA, ORBIT, PLANET, RECT, SEA, SKY, STAR, TEXT, TOWER } from './shaders.ts';

export type World = 'stars' | 'abyss' | 'city';
export const WORLDS: World[] = ['stars', 'abyss', 'city'];
type RGB = [number, number, number];
const TAU = Math.PI * 2;
const SLOTS = 11;
interface Planet { app: App; slot: number; angle: number; size: number; heat: number; born: number; gone: number; x: number; y: number; r: number; front: number; w: number; h: number; look: [string, string]; seed: number }
interface Ship { a: Agent; angle: number; dist: number; born: number; gone: number; x: number; y: number; dir: number; pulse: number; power: number; seen: number; trail: number[] }
export interface Frame { cx: number; cy: number; scale: number }
/** For the moving instruments beside the picture */
export type Paint = (x: number, y: number, w: number, h: number, c: string, a: number) => void;
type Uniforms = Record<string, number | number[]>;

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return (h >>> 0) / 4294967296; };
const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
// Where jellyfish drift, the largest first
const DRIFT = [[-0.12, 0.02], [0.42, -0.28], [-0.55, -0.35], [0.72, 0.42], [-0.86, 0.38], [0.16, 0.62], [-0.38, 0.72], [0.93, -0.42], [-0.96, -0.5], [0.44, 0.78], [-0.16, -0.72]];
const TURN: [number, number] = [Math.cos(-0.2), Math.sin(-0.2)];

/** Collects corners and sends them in one go */
class Batch {
  data = new Float32Array(16_384);
  n = 0;
  room(k: number) {
    if (this.n + k <= this.data.length) return;
    const d = new Float32Array(Math.max(this.data.length * 2, this.n + k));
    d.set(this.data);
    this.data = d;
  }
}

export class StarSystem {
  private gl: WebGLRenderingContext | null;
  private canvas: HTMLCanvasElement;
  private progs: Record<string, { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> }> = {};
  private quad!: WebGLBuffer;
  private ring!: WebGLBuffer;
  private stream!: WebGLBuffer;
  private sheet!: WebGLTexture;
  private soft: { tex: WebGLTexture; buf: WebGLFramebuffer; w: number; h: number; key: string } | null = null;
  private flat = new Batch();
  private dots = new Batch();
  private words = new Batch();
  private names = new Labels();
  private planets: Planet[] = [];
  private ships: Ship[] = [];
  private dust: { x: number; y: number; a: number; s: number; tint: number }[] = [];
  private belt: { a: number; d: number; s: number }[] = [];
  private packets: { t: number; v: number; ang: number; inward: boolean }[] = [];
  private houses = Array.from({ length: 64 }, (_, i) => ({ x: ((i * 0.618034) % 1) * 2 - 1, h: 16 + 78 * hash(`h${i}`), w: 15 + 20 * hash(`w${i}`), s: hash(`s${i}`) }));
  private sailed = 0;
  private marks = new Map<string, { note: string; until: number }>();
  private stats: Stats | null = null;
  private theme: Theme;
  private col!: Record<'bg' | 'ink' | 'line' | 'hot' | 'cool' | 'warn' | 's0' | 's1' | 's2', RGB>;
  private w = 1;
  private h = 1;
  private d = 1;
  private load = 0;
  private flare = 0;
  private time = 0;
  private lastT = 0;
  private born = -1;
  private at: Frame = { cx: 700, cy: 300, scale: 1 };
  private to: Frame = { cx: 700, cy: 300, scale: 1 };
  private hidden = false;
  private pointer: [number, number] | null = null;
  /** Lowered by itself on a computer that cannot keep up */
  quality = 1;
  private slow = { t: 0, n: 0, bad: 0 };
  calm = false;
  quiet = false;
  world: World = 'stars';
  /** Names stay between the instruments */
  edge: [number, number] = [0, 1e5];
  /** How far one looks down on the orbits: 1 is from above */
  tilt = 0.34;
  /** Below this size there are no names */
  least = 0.4;
  hover: string | null = null;
  instruments: (add: Paint, dt: number) => void = () => {};
  onpick: (p: { app: App; x: number; y: number } | null) => void = () => {};
  onship: (a: Agent) => void = () => {};
  onstar: () => void = () => {};
  text: { waiting: string } = { waiting: 'needs you' };
  frames = 0;
  cost = 0;

  constructor(canvas: HTMLCanvasElement, theme: Theme) {
    this.canvas = canvas;
    this.theme = theme;
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power', premultipliedAlpha: true });
    if (this.gl) this.setup();
    this.setTheme(theme);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.gl = canvas.getContext('webgl'); this.soft = null; this.setup(); this.names.scale(this.d); });
    for (let i = 0; i < 620; i++) this.dust.push({ x: Math.random(), y: Math.random(), a: 0.08 + Math.random() ** 3 * 0.8, s: 1 + Math.random() ** 5 * 2.6, tint: Math.random() });
  }
  private setup() {
    const gl = this.gl!;
    const make = (name: string, vs: string, fs: string, attr: string[]) => {
      const p = gl.createProgram()!;
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const x = gl.createShader(t)!;
        gl.shaderSource(x, s);
        gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(name, gl.getShaderInfoLog(x));
        gl.attachShader(p, x);
      }
      attr.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      this.progs[name] = { p, u: new Map() };
    };
    for (const [n, f] of Object.entries({ star: STAR, planet: PLANET, craft: CRAFT, blit: BLIT, nebula: NEBULA, deep: DEEP, jelly: JELLY, sky: SKY, tower: TOWER, sea: SEA })) make(n, RECT, f, ['p']);
    make('flat', FLAT[0], FLAT[1], ['p', 'c', 'e']);
    make('dots', DOTS[0], DOTS[1], ['p', 'c']);
    make('text', TEXT[0], TEXT[1], ['p', 'u']);
    make('orbit', ORBIT[0], ORBIT[1], ['p']);
    const buf = (d: number[]) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; };
    this.quad = buf([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.ring = buf(Array.from({ length: 193 }, (_, i) => [i / 192, -1, i / 192, 1]).flat());
    this.stream = gl.createBuffer()!;
    this.sheet = this.texture();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  private texture() {
    const gl = this.gl!, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  setTheme(t: Theme) {
    this.theme = t;
    this.col = { bg: rgb(t.bg), ink: rgb(t.ink), line: rgb(t.line), hot: rgb(t.hot), cool: rgb(t.cool), warn: rgb(t.warn), s0: rgb(t.star[0]), s1: rgb(t.star[1]), s2: rgb(t.star[2]) };
    for (const p of this.planets) p.look = t.planets[Math.floor(p.seed * t.planets.length)];
  }
  /** The colour of a program, for the instruments */
  colour(id: string): string | null {
    return this.planets.find((p) => p.app.id === id && !p.gone)?.look[0] ?? null;
  }
  /** Where the star stands and how large everything is */
  place(f: Frame, now = false) {
    this.to = f;
    if (now) this.at = { ...f };
  }
  resize(w = this.w, h = this.h) {
    this.w = w;
    this.h = h;
    const d = Math.min(2, devicePixelRatio || 1);
    this.d = Math.min(d, Math.sqrt(5_200_000 / (w * h))) * this.quality;
    const [a, b] = [Math.round(w * this.d), Math.round(h * this.d)];
    if (this.canvas.width === a && this.canvas.height === b) return;
    this.canvas.width = a;
    this.canvas.height = b;
    this.names.scale(this.d);
    // A new size empties the canvas: it is filled at once, or the window would flash black while it is pulled
    this.again = true;
  }
  /** A font has arrived: write the names again */
  refill() {
    if (this.again && this.gl && !this.hidden) this.again = false, this.draw(0.001);
  }
  private again = false;
  rewrite() {
    this.names.scale(this.d);
  }
  mark(id: string, note = '', seconds = 25) {
    this.marks.set(id, { note, until: this.time + seconds });
  }
  unmark() {
    this.marks.clear();
  }
  ignite() {
    this.born = this.time;
  }
  get lit() {
    return this.born >= 0;
  }
  feed(s: Stats) {
    this.stats = s;
    const total = s.memTotal || 1;
    // The largest and the busiest; those that are there already stay as long as they nearly belong
    const score = (a: App) => a.mem / total + a.cpu / 60 + (this.planets.some((p) => p.app.id === a.id && !p.gone) ? 0.012 : 0);
    const want = [...s.apps].sort((a, b) => score(b) - score(a)).slice(0, SLOTS);
    for (const p of this.planets) {
      const a = want.find((x) => x.id === p.app.id);
      if (a) p.app = a, (p.gone = 0);
      else if (!p.gone) p.gone = this.time;
    }
    for (const a of want) {
      if (this.planets.some((p) => p.app.id === a.id)) continue;
      const used = new Set(this.planets.filter((p) => !p.gone).map((p) => p.slot));
      const free = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !used.has(i));
      if (!free.length) continue;
      const seed = hash(a.id);
      // Small ones near the star, large ones further out, where there is room
      const rank = want.filter((x) => x.mem < a.mem).length;
      const slot = free.sort((x, y) => Math.abs(x - rank) - Math.abs(y - rank))[0];
      // Neighbours should not look alike
      const looks = this.theme.planets, near = this.planets.filter((p) => !p.gone).map((p) => p.look);
      const n = Math.floor(seed * looks.length), look = Array.from(looks, (_, i) => looks[(n + i) % looks.length]).sort((x, y) => near.filter((l) => l === x).length - near.filter((l) => l === y).length)[0];
      this.planets.push({ app: a, slot, angle: slot * 2.4 + hash(`${a.id}~`) * 0.7, size: 0, heat: 0, born: Math.max(this.time, this.born + 0.5 + slot * 0.09), gone: 0, x: 0, y: 0, r: 0, front: 0, w: 0, h: 0, look, seed });
    }
    const n = Math.min(260, Math.max(0, s.procs - want.reduce((x, a) => x + a.procs, 0)));
    while (this.belt.length < n) this.belt.push({ a: Math.random() * TAU, d: (Math.random() + Math.random() + Math.random()) / 3, s: 0.6 + Math.random() ** 2 * 1.3 });
    this.belt.length = Math.min(this.belt.length, n);
  }
  crew(l: Agent[]) {
    for (const s of this.ships) {
      const a = l.find((x) => x.id === s.a.id);
      if (!a) { if (!s.gone) s.gone = this.time; continue; }
      if (a.count > s.seen) s.pulse = 1;
      s.seen = a.count;
      s.a = a;
      s.gone = 0;
    }
    for (const a of l.slice(0, 9)) if (!this.ships.some((s) => s.a.id === a.id)) this.ships.push({ a, angle: hash(a.id) * 0.8 + 2.4 * this.sailed++, dist: 0.6 + ((this.sailed * 0.382) % 1) * 0.28, born: this.time, gone: 0, x: 0, y: 0, dir: 0, pulse: 1, power: 0, seen: a.count, trail: [] });
  }
  /** Something happened: a short flash of the star */
  flash(n = 0.5) {
    this.flare = Math.min(1, this.flare + n);
  }
  point(x: number, y: number | null) {
    this.pointer = y === null ? null : [x, y];
    const p = y === null ? undefined : this.near(x, y);
    this.hover = p?.app.id ?? (y !== null && this.ship(x, y) ? '\0ship' : null);
  }
  private ship(x: number, y: number) {
    return this.ships.find((q) => !q.gone && Math.hypot(q.x - x, q.y - y) < 20);
  }
  pick(x: number, y: number) {
    const s = this.ship(x, y);
    if (s) return this.onship(s.a), true;
    const p = this.near(x, y);
    if (!p && this.world === 'stars' && Math.hypot(x - this.at.cx, y - this.at.cy) < 58 * this.at.scale) return this.onstar(), true;
    if (p) this.choose(p.app.id);
    else this.onpick(null);
    return !!p;
  }
  /** As if somebody had clicked on this program */
  choose(id: string) {
    const p = this.planets.find((q) => q.app.id === id && !q.gone);
    if (p) this.onpick({ app: p.app, x: p.x + (this.world === 'city' ? p.w / 2 : 0), y: this.world === 'city' ? p.y - p.h : p.y });
    return !!p;
  }
  private near(x: number, y: number): Planet | undefined {
    if (this.world === 'city') return this.planets.find((p) => !p.gone && Math.abs(p.x - x) < p.w / 2 + 6 && y < p.y + 6 && y > p.y - p.h - 14);
    return this.planets.filter((p) => !p.gone && Math.hypot(p.x - x, p.y - y) < Math.max(18, p.r + 8)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  }
  sleep(on: boolean) {
    this.hidden = on;
    this.slow = { t: 0, n: 0, bad: 0 };
  }
  private orbit(d: number, a: number, tilt = this.tilt, turn = -0.2): [number, number, number] {
    const x = Math.cos(a) * d, y = Math.sin(a) * d * tilt, c = Math.cos(turn), s = Math.sin(turn);
    return [this.at.cx + (x * c - y * s) * this.at.scale, this.at.cy + (x * s + y * c) * this.at.scale, Math.sin(a)];
  }
  private static dist = (slot: number) => 94 + slot * 31 + slot * slot * 0.85;
  /** The present picture as a PNG */
  async photo(): Promise<Uint8Array> {
    this.draw(0.016);
    const b = await new Promise<Blob | null>((r) => this.canvas.toBlob(r, 'image/png'));
    return new Uint8Array((await b?.arrayBuffer()) ?? []);
  }
  /** A picture of its own size, for keeping. What is on the screen stays as it was. */
  still(w: number, h: number, f: Frame, edge: [number, number], tilt = this.tilt): HTMLCanvasElement {
    const out = document.createElement('canvas'), old = { w: this.w, h: this.h, at: { ...this.at }, to: this.to, edge: this.edge, tilt: this.tilt, pointer: this.pointer, hover: this.hover, show: this.instruments };
    this.pointer = this.hover = null;
    this.instruments = () => {};
    this.edge = edge;
    this.tilt = tilt;
    this.place(f, true);
    this.resize(w, h);
    // The names find their places within a second
    for (let i = 0; i < 24; i++) this.draw(0.04);
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    Object.assign(this, { edge: old.edge, tilt: old.tilt, pointer: old.pointer, hover: old.hover, instruments: old.show, to: old.to });
    this.at = old.at;
    this.resize(old.w, old.h);
    this.refill();
    return out;
  }
  /** Draws the next picture */
  tick(ms: number, fps: number) {
    const gap = ms - this.lastT;
    this.lastT = ms;
    if (this.hidden || !this.gl) return;
    const t0 = performance.now();
    this.draw(Math.min(0.12, Math.max(0.001, gap / 1000)));
    this.frames++;
    this.cost = this.cost * 0.95 + (performance.now() - t0) * 0.05;
    // Can this computer keep up? If not, coarser pictures are better than jerky ones.
    const s = this.slow;
    if (gap < 250) s.t += gap, s.n++;
    if (s.t > 3000) {
      s.bad = (s.n * 1000) / s.t < fps * 0.72 ? s.bad + 1 : 0;
      if (s.bad >= 2 && this.quality > 0.5) this.quality = this.quality > 0.8 ? 0.72 : 0.5, (s.bad = 0), this.resize();
      s.t = s.n = 0;
    }
  }
  private draw(dt: number) {
    this.time += dt;
    const t = this.time, calm = this.calm ? 0.25 : 1;
    const k = 1 - Math.exp(-dt * 4.5);
    for (const q of ['cx', 'cy', 'scale'] as const) this.at[q] += (this.to[q] - this.at[q]) * k;
    this.load += ((this.stats?.cpu ?? 0) / 100 - this.load) * (1 - Math.exp(-dt * 1.6));
    this.flare *= Math.exp(-dt * 2.2);
    const since = this.born < 0 ? 0 : t - this.born, open = ease(since / 1.1), total = this.stats?.memTotal || 1;
    for (const p of this.planets) {
      p.angle += (dt * calm * 0.42) / (StarSystem.dist(p.slot) / 94) ** 1.5;
      p.size += (Math.min(30, 5 + 46 * Math.sqrt(p.app.mem / total)) - p.size) * (1 - Math.exp(-dt * 2));
      p.heat += (Math.min(1, p.app.cpu / 22) - p.heat) * (1 - Math.exp(-dt * 1.4));
      this.lay(p, t * calm, p.gone ? 1 - ease((t - p.gone) / 0.9) : ease((t - p.born) / 0.9));
    }
    this.planets = this.planets.filter((p) => !p.gone || t - p.gone <= 1);
    this.fly(dt, t);
    const over = this.pointer ? this.near(...this.pointer) : undefined;
    if (!this.gl || this.gl.isContextLost()) return;
    const gl = this.gl, st = t * (this.calm ? 0.3 : 1);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.world === 'abyss') this.abyss(st, open);
    else if (this.world === 'city') this.city(t, st, open, since);
    else this.stars(t, st, open, since);
    this.crafts(t, st);
    this.rings(t);
    this.tell(over, dt);
    this.shade();
    const hex = new Map<string, RGB>();
    this.instruments((x, y, w, h, c, a) => { let q = hex.get(c); if (!q) hex.set(c, (q = rgb(c))); this.box(x, y, w, h, q, a); }, dt);
    this.flush();
  }
  /** Where a program is: on its orbit, adrift, or in its street */
  private lay(p: Planet, t: number, show: number) {
    const k = this.at.scale, rank = SLOTS - 1 - p.slot;
    if (this.world === 'abyss') {
      const [u, v] = DRIFT[rank], a = p.seed * 40;
      p.x = this.at.cx + (u * 445 + Math.sin(t * 0.09 + a) * 26 + Math.sin(t * 0.23 + a * 2) * 7) * k;
      p.y = this.at.cy + (v * 172 + Math.sin(t * 0.13 + a * 3) * 16) * k;
      p.front = 0.5;
      p.r = p.size * 1.15 * k * show;
    } else if (this.world === 'city') {
      p.x = this.at.cx + (rank % 2 ? 1 : -1) * Math.ceil(rank / 2) * 80 * k;
      p.y = this.ground;
      p.front = 1;
      p.w = (36 + p.size * 0.95) * k;
      p.h = (24 + (p.size / 30) ** 1.5 * 250) * k * show;
      p.r = show > 0.05 ? p.size * k : 0;
    } else {
      const [x, y, f] = this.orbit(StarSystem.dist(p.slot), p.angle);
      p.x = x;
      p.y = y;
      p.front = f;
      p.r = p.size * k * (0.86 + 0.14 * f) * show;
    }
  }
  private get ground() {
    return this.at.cy + 178 * this.at.scale;
  }
  private fly(dt: number, t: number) {
    const k = this.at.scale, city = this.world === 'city';
    for (const s of this.ships) {
      const boss = s.a.parent ? this.ships.find((x) => x.a.id === s.a.parent) : undefined;
      s.power += ((s.a.state === 'working' ? 1 : 0.15) - s.power) * (1 - Math.exp(-dt * 1.5));
      s.angle -= dt * (0.02 + 0.13 * s.power) * (this.calm ? 0.3 : 1);
      let x: number, y: number;
      if (boss && !boss.gone) {
        const i = this.ships.filter((q) => q.a.parent === s.a.parent).indexOf(s), o = (34 + 19 * Math.floor(i / 2)) * (0.45 + 0.55 * k), side = i % 2 ? 1 : -1, c = Math.cos(boss.dir), n = Math.sin(boss.dir);
        x = boss.x - c * o - n * o * 0.62 * side;
        y = boss.y - n * o + c * o * (city || this.world === 'abyss' ? 0.4 : 0.62) * side + Math.sin(t * 1.3 + i * 2) * 1.6;
      } else if (this.world === 'stars') [x, y] = this.orbit(StarSystem.dist(SLOTS - 1) * s.dist, s.angle, this.tilt + 0.02, -0.34 + (s.dist - 0.6) * 1.1);
      else [x, y] = this.orbit(430 * (0.45 + 0.55 * s.dist), s.angle, city ? 0.08 : 0.4, city ? 0.03 : -0.1);
      if (city && !boss) y -= 168 * k;
      if (s.x && Math.hypot(x - s.x, y - s.y) > 0.02) {
        // Submarines and cars stay upright
        const a = Math.atan2(y - s.y, x - s.x), flat = this.world !== 'stars', to = flat ? Math.atan2(Math.sin(a) * 0.45, Math.cos(a)) : a;
        s.dir += Math.atan2(Math.sin(to - s.dir), Math.cos(to - s.dir)) * (1 - Math.exp(-dt * 5));
      }
      const jump = s.x && Math.hypot(x - s.x, y - s.y) > 60;
      s.x = x;
      s.y = y;
      s.pulse = Math.max(0, s.pulse - dt * 0.8);
      if (jump) s.trail.length = 0;
      const l = s.trail.length;
      if (!l || Math.hypot(x - s.trail[l - 2], y - s.trail[l - 1]) > 3) s.trail.push(x, y);
      if (s.trail.length > 72) s.trail.splice(0, 2);
    }
    this.ships = this.ships.filter((s) => !s.gone || t - s.gone <= 0.8);
    // Bytes on their way: more of them, not faster ones
    const rate = (b: number) => (b < 400 ? 0 : Math.min(26, 1.2 * Math.log2(b / 400)));
    const go = (b: number, inward: boolean) => { if (Math.random() < rate(b) * dt * (this.calm ? 0.4 : 1)) this.packets.push({ t: 0, v: 0.3 + Math.random() * 0.25, ang: (inward ? -0.5 : 2.5) + (Math.random() - 0.5) * 0.5, inward }); };
    if (this.stats) go(this.stats.down, true), go(this.stats.up, false);
    for (const p of this.packets) p.t += dt * p.v;
    this.packets = this.packets.filter((p) => p.t < 1).slice(-160);
  }

  // ---- drawing ----
  private use(name: string, set: Uniforms = {}) {
    const gl = this.gl!, p = this.progs[name];
    gl.useProgram(p.p);
    set.res = [this.w, this.h];
    for (const k in set) {
      if (!p.u.has(k)) p.u.set(k, gl.getUniformLocation(p.p, k));
      const l = p.u.get(k)!, v = set[k];
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2fv(l, v);
      else if (v.length === 3) gl.uniform3fv(l, v);
      else gl.uniform4fv(l, v);
    }
  }
  private attr(buf: WebGLBuffer, sizes: number[]) {
    const gl = this.gl!, all = sizes.reduce((a, b) => a + b, 0) * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let o = 0;
    for (let i = 0; i < 3; i++) {
      if (i < sizes.length) gl.enableVertexAttribArray(i), gl.vertexAttribPointer(i, sizes[i], gl.FLOAT, false, all, o), (o += sizes[i] * 4);
      else gl.disableVertexAttribArray(i);
    }
  }
  private rect(name: string, x: number, y: number, w: number, h: number, set: Uniforms, dir = [1, 0]) {
    this.use(name, { ...set, box: [x, y, w, h], dir });
    this.attr(this.quad, [2]);
    this.gl!.drawArrays(this.gl!.TRIANGLE_STRIP, 0, 4);
  }
  /** A soft background, drawn at a fraction of the size. With a key it is kept until something changes. */
  private backdrop(name: string, part: number, set: Uniforms, t: number, key = '') {
    const gl = this.gl!, w = Math.max(8, Math.round(this.canvas.width / part)), h = Math.max(8, Math.round(this.canvas.height / part));
    if (this.soft?.w !== w || this.soft.h !== h) {
      if (this.soft) gl.deleteTexture(this.soft.tex), gl.deleteFramebuffer(this.soft.buf);
      const tex = this.texture(), buf = gl.createFramebuffer()!;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buf);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.soft = { tex, buf, w, h, key: '\0' };
    }
    gl.disable(gl.BLEND);
    if (!key || this.soft.key !== key) {
      this.soft.key = key;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.soft.buf);
      gl.viewport(0, 0, w, h);
      this.rect(name, this.w / 2, this.h / 2, this.w / 2, this.h / 2, { asp: this.w / this.h, ...set });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, this.soft.tex);
    this.rect('blit', this.w / 2, this.h / 2, this.w / 2, this.h / 2, { t: key ? 0 : (t * 7) % 13 });
    gl.enable(gl.BLEND);
  }
  private corner(x: number, y: number, c: RGB, a: number, e: number, w: number) {
    const b = this.flat;
    b.room(8);
    const d = b.data;
    d[b.n++] = x; d[b.n++] = y; d[b.n++] = c[0]; d[b.n++] = c[1]; d[b.n++] = c[2]; d[b.n++] = a; d[b.n++] = e; d[b.n++] = w;
  }
  private box(x: number, y: number, w: number, h: number, c: RGB, a: number, a2 = a) {
    if (w <= 0 || h <= 0) return;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) this.corner(x + i * w, y + j * h, c, j ? a2 : a, 0, 99);
  }
  /** A line with soft edges, from one width and strength to another */
  private seg(x1: number, y1: number, x2: number, y2: number, c: RGB, a1: number, a2: number, w1 = 1, w2 = w1) {
    const l = Math.hypot(x2 - x1, y2 - y1);
    if (l < 0.01) return;
    const nx = -(y2 - y1) / l, ny = (x2 - x1) / l, h1 = w1 / 2 + 0.6 / this.d, h2 = w2 / 2 + 0.6 / this.d, k1 = h1 * this.d, k2 = h2 * this.d;
    const A = [x1 + nx * h1, y1 + ny * h1, a1, 1, k1], B = [x1 - nx * h1, y1 - ny * h1, a1, -1, k1], C = [x2 + nx * h2, y2 + ny * h2, a2, 1, k2], D = [x2 - nx * h2, y2 - ny * h2, a2, -1, k2];
    for (const p of [A, B, C, C, B, D]) this.corner(p[0], p[1], c, p[2], p[3], p[4]);
  }
  private arc(x: number, y: number, r: number, c: RGB, a: number, w = 1, from = 0, to = TAU) {
    const n = Math.max(8, Math.ceil(((to - from) / TAU) * Math.min(72, 18 + r)));
    for (let i = 0; i < n; i++) { const p = from + ((to - from) * i) / n, q = from + ((to - from) * (i + 1)) / n; this.seg(x + Math.cos(p) * r, y + Math.sin(p) * r, x + Math.cos(q) * r, y + Math.sin(q) * r, c, a, a, w); }
  }
  private dot(x: number, y: number, s: number, c: RGB, a: number) {
    const b = this.dots;
    b.room(7);
    const d = b.data;
    d[b.n++] = x; d[b.n++] = y; d[b.n++] = s * this.d; d[b.n++] = c[0]; d[b.n++] = c[1]; d[b.n++] = c[2]; d[b.n++] = a;
  }
  /** Sends what has been collected: whatever comes later lies above it */
  private flush() {
    const gl = this.gl!;
    for (const [b, name, sizes, mode, n] of [[this.dots, 'dots', [3, 4], gl.POINTS, 7], [this.flat, 'flat', [2, 4, 2], gl.TRIANGLES, 8]] as const) {
      if (!b.n) continue;
      this.use(name);
      this.attr(this.stream, [...sizes]);
      gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n), gl.STREAM_DRAW);
      gl.drawArrays(mode, 0, b.n / n);
      b.n = 0;
    }
  }
  private sky(open: number, low: number, twinkle: number) {
    for (const s of this.dust) {
      const y = s.y * this.h;
      if (y > low) continue;
      const x = (((s.x * this.w + (this.at.cx - this.w / 2) * 0.05 * s.s) % this.w) + this.w) % this.w;
      const c = s.tint > 0.86 ? this.col.s1 : s.tint < 0.12 ? this.col.cool : this.col.line;
      this.dot(x, y, s.s * 1.5, c, s.a * (0.4 + 0.6 * open) * Math.min(1, (low - y) / 140) * (s.s > 1.8 ? 0.8 + 0.2 * Math.sin(twinkle * 1.7 + s.x * 60) : 1));
    }
  }
  private stars(t: number, st: number, open: number, since: number) {
    const { line, hot, cool, bg, s1 } = this.col, k = this.at.scale, gl = this.gl!;
    this.backdrop('nebula', 4, { bg, a: s1, b: cool, seed: 3.7 }, t, `stars ${this.theme.id} ${this.w} ${this.h}`);
    this.sky(open, 1e6, st);
    this.flush();
    this.attr(this.ring, [2]);
    for (const p of this.planets) {
      const show = p.gone ? 1 - ease((t - p.gone) / 0.9) : ease((t - p.born + 0.35) / 1.2);
      this.use('orbit', { at: [this.at.cx, this.at.cy], o: [StarSystem.dist(p.slot) * k, this.tilt, p.angle, this.d], turn: TURN, show, on: this.hover === p.app.id || this.marks.has(p.app.id) ? 1 : 0, thick: this.hover === p.app.id ? 1.3 : 0.75 + 0.25 * Math.min(1, k), c: line });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 386);
    }
    const B = StarSystem.dist(SLOTS) + 24;
    for (const b of this.belt) {
      b.a += 0.00045 * (this.calm ? 0.3 : 1);
      const q = this.orbit(B + (b.d - 0.5) * 78, b.a);
      this.dot(q[0], q[1], (1.6 + b.s * 1.5) * Math.min(1.15, k + 0.25), line, (0.16 + 0.26 * (0.5 + 0.5 * q[2])) * b.s * open);
    }
    const far = Math.max(this.w, this.h) * 0.62;
    for (const p of this.packets) {
      const place = (f: number): [number, number] => { const r = p.inward ? far * (1 - f) + 62 * k : 62 * k + far * f, a = p.ang + (p.inward ? f : -f) * 0.7; return [this.at.cx + Math.cos(a) * r, this.at.cy + Math.sin(a) * r * 0.5]; };
      const [x, y] = place(p.t), [x2, y2] = place(Math.max(0, p.t - 0.045)), a = Math.sin(Math.PI * Math.min(1, p.t * 1.05)), c = p.inward ? cool : hot;
      this.seg(x2, y2, x, y, c, 0, 0.55 * a, 0.4, 1.3);
      this.dot(x, y, 4.2, c, 0.85 * a);
    }
    this.flush();
    const body = (p: Planet) => {
      if (p.r < 0.3) return;
      const moons = Math.min(3, Math.floor(Math.log2(Math.max(1, p.app.procs)) / 1.5)), m: [number, number, number][] = [];
      if (p.r > 7) for (let i = 0; i < moons; i++) { const a = st * (0.5 - i * 0.11) + p.seed * 30 + i * 2.2, r = p.r * (1.75 + i * 0.42) + 3; m.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.36, Math.sin(a)]); }
      const moon = (q: [number, number, number]) => this.dot(q[0], q[1], 3.4 + p.r * 0.07, line, 0.62 + 0.25 * q[2]);
      for (const q of m) if (q[2] < 0) moon(q);
      this.flush();
      const dx = this.at.cx - p.x, dy = this.at.cy - p.y, l = Math.hypot(dx, dy) || 1;
      this.rect('planet', p.x, p.y, p.r * 2.4, p.r * 2.4, { c0: rgb(p.look[0]), c1: rgb(p.look[1]), hot, sun: [dx / l, dy / l, 0.42 - 0.3 * p.front], heat: p.heat, seed: p.seed * 40, t: st, ring: p.app.system ? 1 : 0, px: 1 / (p.r * this.d) });
      for (const q of m) if (q[2] >= 0) moon(q);
      this.flush();
    };
    const sorted = [...this.planets].sort((a, b) => a.front - b.front);
    for (const p of sorted) if (p.front < 0) body(p);
    this.star(t, open, since, this.at.cx, this.at.cy, 1);
    for (const p of sorted) if (p.front >= 0) body(p);
  }
  private star(t: number, open: number, since: number, x: number, y: number, size: number) {
    const pop = since > 0 && since < 1.4 ? Math.sin(Math.min(1, since / 0.7) * Math.PI) * 0.35 : 0, load = Math.min(1, this.load + this.flare * 0.6 + pop);
    const r = 58 * 4.2 * size * this.at.scale * (0.9 + 0.2 * load) * (0.25 + 0.75 * open);
    this.rect('star', x, y, r, r, { t: t * (this.calm ? 0.35 : 1), load, born: open, c0: this.col.s0, c1: this.col.s1, c2: this.col.s2 });
  }
  private abyss(t: number, open: number) {
    const { line, hot, cool, bg, s1 } = this.col, k = this.at.scale, load = Math.min(1, this.load + this.flare * 0.6);
    this.backdrop('deep', 3, { bg, sun: s1, cool, t, load: load * open, lx: (this.at.cx / this.w) * 2 - 1, open }, t);
    // Snow sinks: the slow rain of the deep sea
    for (const s of this.dust) this.dot(((s.x + Math.sin(t * 0.05 + s.y * 20) * 0.006 + 1) % 1) * this.w, ((s.y + t * 0.0035 * s.s) % 1) * this.h, s.s * 1.9, line, s.a * 0.4 * open);
    for (const b of this.belt) {
      b.a += 0.0016 * (this.calm ? 0.3 : 1);
      const at = (a: number) => { const w = (b.d - 0.5) * 120; return [this.at.cx + (Math.cos(a) * (330 + w) + Math.sin(a * 3 + t * 0.1) * 46) * k, this.at.cy + (112 + Math.sin(a) * (54 + w * 0.42) + Math.cos(a * 2 + t * 0.13) * 20 + (b.s - 1) * 30) * k]; };
      const [x, y] = at(b.a), [x2, y2] = at(b.a - 0.019), al = (0.14 + 0.34 * (0.5 + 0.5 * Math.sin(b.a * 5 + t * 0.6))) * open, l = 0.5 + 0.5 * k;
      this.seg(x2, y2, x, y, line, al * 0.1, al, 0.2, (1.1 + b.s * 0.7) * l);
    }
    for (const p of this.packets) {
      const x = this.at.cx + (Math.sin(p.ang * 40) * 430 + Math.sin(p.t * 14 + p.ang * 9) * 6) * k, f = p.inward ? p.t : 1 - p.t, y = this.at.cy + (f * 480 - 250) * k, a = Math.sin(Math.PI * p.t), r = (1.6 + (p.v - 0.3) * 9) * (0.4 + 0.6 * k);
      if (p.inward) this.dot(x, y, r * 2.4, cool, 0.8 * a);
      else this.arc(x, y, r, hot, 0.5 * a, 0.7), this.dot(x - r * 0.35, y - r * 0.35, r * 0.9, line, 0.5 * a);
    }
    this.flush();
    for (const p of [...this.planets].sort((a, b) => a.size - b.size)) if (p.r > 0.3) this.rect('jelly', p.x, p.y, p.r * 3, p.r * 3, { c0: rgb(p.look[0]), c1: rgb(p.look[1]), hot, t, heat: p.heat, seed: p.seed * 40, ring: p.app.system ? 1 : 0, show: Math.min(1, p.r / (p.size * k || 1)) });
  }
  private city(t: number, st: number, open: number, since: number) {
    const { line, hot, cool, bg, s1 } = this.col, k = this.at.scale, g = this.ground, load = Math.min(1, this.load + this.flare * 0.6);
    const lx = (this.at.cx / this.w) * 2 - 1;
    this.backdrop('sky', 3, { bg, sun: s1, cool, t: st, load: load * open, lx, ly: (g / this.h) * 2 - 1, open }, t);
    this.sky(open, g - 30 * k, st);
    this.flush();
    this.star(t, open, since, this.at.cx, g - (78 + 66 * load) * k, 1.25);
    const deep = Math.min(this.h - g, 470 * k);
    this.box(0, g, this.w, deep, bg, 0.86, 0.5);
    this.flush();
    this.rect('sea', this.at.cx, g + deep / 2, this.w, deep / 2, { bg, sun: s1, t: st, load, wide: this.w / (130 * k), open });
    const win = this.theme.id === 'perihelion' ? [1, 0.86, 0.6] : this.col.s1;
    const block = (x: number, w: number, h: number, set: Uniforms) => {
      const all: Uniforms = { t: st, size: [w * this.d, h * this.d], cell: Math.max(4, 6.6 * k * this.d), side: x < this.at.cx ? 1 : -1, bg, win, hot, sun: s1, load: load * open, ...set };
      this.rect('tower', x, g + (h * 0.42) / 2 + 0.5, w / 2, (h * 0.42) / 2, { ...all, mirror: 1 });
      this.rect('tower', x, g - h / 2, w / 2, h / 2, { ...all, mirror: 0 });
    };
    const n = Math.min(this.houses.length, Math.round((this.stats?.procs ?? 0) / 9));
    for (const q of this.houses.slice(0, n)) block(this.at.cx + q.x * 560 * k, q.w * k, q.h * k * open, { c0: [0.2, 0.22, 0.27], c1: [0.07, 0.08, 0.11], lit: 0.13, heat: 0, seed: q.s, far: 1 });
    // Haze between the far and the near houses
    this.box(this.at.cx - 620 * k, g - 60 * k, 1240 * k, 60 * k, this.col.s1, 0, 0.05 + 0.05 * load);
    this.flush();
    for (const p of [...this.planets].sort((a, b) => a.size - b.size)) if (p.h > 1) block(p.x, p.w, p.h, { c0: rgb(p.look[0]), c1: rgb(p.look[1]), lit: 0.12 + 0.8 * p.heat, heat: p.heat, seed: p.seed, far: 0 });
    // A light on each roof: it blinks while the program works hard
    for (const p of this.planets) if (p.h > 8) this.dot(p.x + (p.x < this.at.cx ? -1 : 1) * p.w * 0.06, p.y - p.h - 1, (4 + 4 * p.heat) * (0.4 + 0.6 * k), hot, p.heat > 0.35 ? 0.35 + 0.65 * Math.max(0, Math.sin(st * 5 + p.seed * 9)) : 0.4);
    this.seg(this.at.cx - 640 * k, g + 0.5, this.at.cx, g + 0.5, s1, 0, 0.55, 1);
    this.seg(this.at.cx, g + 0.5, this.at.cx + 640 * k, g + 0.5, s1, 0.55, 0, 1);
    for (const p of this.packets) {
      const side = (f: number) => this.at.cx + (p.inward ? 1 : -1) * (p.inward ? 1 - f : f) * 560 * k, x = side(p.t), y = g + (4 + (Math.abs(p.ang * 7) % 1) * 8) * k, a = Math.min(1, (p.inward ? 1 - p.t : p.t) * 6), c = p.inward ? line : hot;
      this.seg(side(Math.max(0, p.t - 0.03)), y, x, y, c, 0, 0.5 * a, 0.5, 1.4);
      this.dot(x, y, 4 * (0.4 + 0.6 * k), c, 0.9 * a);
    }
    void cool;
    this.flush();
  }
  private crafts(t: number, st: number) {
    const { cool, warn } = this.col, k = 0.55 + 0.45 * this.at.scale, kind = WORLDS.indexOf(this.world);
    for (const s of this.ships) {
      const show = s.gone ? 1 - ease((t - s.gone) / 0.8) : ease((t - s.born) / 0.8), c = s.a.state === 'waiting' ? warn : cool, l = [...s.trail, s.x, s.y], n = l.length / 2 - 1;
      for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; this.seg(l[i * 2], l[i * 2 + 1], l[i * 2 + 2], l[i * 2 + 3], c, a * a * 0.42 * show, b * b * 0.42 * show, 0.3 + a * 2.2 * k, 0.3 + b * 2.2 * k); }
      // It asks for the person: a calm beacon. A new step: one ring.
      if (s.a.state === 'waiting' && !s.a.parent) for (const o of [0, 0.5]) { const f = (t * 0.45 + o) % 1; this.arc(s.x, s.y, (13 + f * 24) * k, c, (1 - f) ** 1.5 * 0.8 * show, 1.3); }
      else if (s.pulse > 0) this.arc(s.x, s.y, (12 + (1 - s.pulse) * 20) * k, c, s.pulse ** 1.5 * 0.55 * show, 1);
    }
    this.flush();
    for (const s of this.ships) {
      const show = s.gone ? 1 - ease((t - s.gone) / 0.8) : ease((t - s.born) / 0.8), z = (s.a.parent ? 8.5 : 17) * k * 2.6, c = s.a.state === 'waiting' ? warn : cool;
      this.rect('craft', s.x, s.y, z, z, { col: c, kind, t: st, power: s.power, show, px: 2.6 / (z * this.d), flip: kind && Math.cos(s.dir) < 0 ? -1 : 1 }, [Math.cos(s.dir), Math.sin(s.dir)]);
    }
  }
  /** Around what somebody points at */
  private rings(t: number) {
    const { warn, line } = this.col;
    const at = (p: Planet): [number, number, number] => (this.world === 'city' ? [p.x, p.y - p.h / 2, Math.max(p.w, p.h) / 2 + 12] : [p.x, p.y, p.r * 1.35 + 9]);
    for (const [id, m] of this.marks) {
      if (t > m.until) { this.marks.delete(id); continue; }
      const p = this.planets.find((q) => q.app.id === id && !q.gone);
      if (!p) continue;
      const [x, y, r] = at(p), f = (t * 0.6) % 1;
      for (let i = 0; i < 4; i++) this.arc(x, y, r, warn, 0.95, 1.6, t * 0.35 + (i * TAU) / 4, t * 0.35 + (i * TAU) / 4 + 1.05);
      this.arc(x, y, r + f * 22, warn, (1 - f) ** 1.5 * 0.55, 1);
    }
    const p = this.planets.find((q) => q.app.id === this.hover && !q.gone);
    if (p && !this.marks.has(p.app.id)) { const [x, y, r] = at(p); for (let i = 0; i < 4; i++) this.arc(x, y, r, line, 0.8, 1.2, (i * TAU) / 4 + 0.5, (i * TAU) / 4 + 1.07); }
    this.flush();
  }
  /** Names stand beside their bodies: at the right, or else at the left. Where there is no room, the smaller one is silent. */
  private tell(over: Planet | undefined, dt: number) {
    const k = this.at.scale, R = 50 * k, small = k < this.least, [from, to] = this.edge, t = this.time, T = this.theme;
    const taken: number[][] = this.world === 'stars' ? [[this.at.cx - R, this.at.cy - R, 2 * R, 2 * R]] : this.world === 'city' ? this.planets.map((p) => [p.x - p.w / 2, p.y - p.h - 6, p.w, p.h]) : [];
    const free = (x: number, y: number, w: number, h: number) => x >= from && x + w <= to && !taken.some((b) => x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h);
    const fade = 1 - Math.exp(-dt * 9), b = this.words;
    const put = (l: Label, x: number, gap: number, y: number, want: number, must: boolean, lead: RGB | null) => {
      const place = (left: boolean) => (left ? x - gap - l.w : x + gap);
      // The side is kept as long as it is free, so that names do not jump about
      const sides = [l.left, !l.left], side = want > 0 ? sides.find((s) => free(place(s), y, l.w, l.h)) : undefined;
      if (side !== undefined) l.left = side;
      else if (must) l.left = x + gap + l.w > to;
      const ok = want > 0 && (side !== undefined || must);
      if (ok) taken.push([place(l.left), y, l.w, l.h]);
      l.on += ((ok ? want : 0) - l.on) * fade;
      if (l.on < 0.02 || l.slot < 0) return;
      // On whole points of the screen the letters stay sharp
      const px = Math.round(place(l.left) * this.d) / this.d, py = Math.round(y * this.d) / this.d, [u1, v1, u2, v2] = this.names.uv(l);
      b.room(30);
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) { const d = b.data; d[b.n++] = px + i * l.w; d[b.n++] = py + j * l.h; d[b.n++] = i ? u2 : u1; d[b.n++] = j ? v2 : v1; d[b.n++] = l.on; }
      if (lead) { const lx = l.left ? px + l.w + 1 : px - 1; this.seg(lx, py + 3, lx, py + l.h - 3, lead, 0.9 * l.on, 0.9 * l.on, 1.2); }
    };
    const veil = (s: string) => (this.quiet ? '•'.repeat(Math.min(8, Math.max(3, s.length))) : s);
    for (const s of [...this.ships].sort((a, c) => c.a.last - a.a.last)) {
      if (s.a.parent) continue;
      const st = s.a.steps.at(-1), ask = s.a.state === 'waiting', c = ask ? T.warn : T.cool;
      const what = ask ? this.text.waiting : st ? `${st.tool}${st.target ? ` ${veil(st.target)}` : ''}` : '';
      const l = this.names.write(`s ${s.a.id}`, veil(s.a.project || s.a.kind), what, { name: c, value: ask ? T.warn : T.ink, bg: T.bg }, !!what, t);
      put(l, s.x, this.world === 'stars' ? 19 : 31, s.y - 26, s.gone || small ? 0 : 1, false, ask ? this.col.warn : this.col.cool);
    }
    for (const p of [...this.planets].sort((a, c) => Number(c === over) - Number(a === over) || Number(this.marks.has(c.app.id)) - Number(this.marks.has(a.app.id)) || c.size + c.heat * 20 - a.size - a.heat * 20)) {
      const m = this.marks.get(p.app.id), cpu = m?.note ? m.note : p.app.tag !== undefined ? p.app.tag : p === over || p.heat > 0.12 ? `${p.app.cpu < 10 ? p.app.cpu.toFixed(1) : Math.round(p.app.cpu)}%` : '';
      const l = this.names.write(`p ${p.app.id}`, veil(p.app.name), cpu, { name: m ? T.warn : T.ink, value: m ? T.warn : T.hot, bg: T.bg }, false, t);
      const on = p.gone || p.r <= 2 || (small && p !== over) ? 0 : p === over || m ? 1 : 0.76 + 0.2 * p.front, must = p === over || !!m;
      if (this.world === 'city') put(l, p.x, -p.w / 2 - 2, p.y - p.h - 26, on, must, null);
      else put(l, p.x, p.r * 0.78 + 5, p.y - p.r * (this.world === 'abyss' ? 1.5 : 0.72) - 14, on, must, null);
    }
    const gl = this.gl!;
    this.flush();
    gl.bindTexture(gl.TEXTURE_2D, this.sheet);
    if (this.names.fresh) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.names.sheet);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      this.names.fresh = false;
    }
    if (!b.n) return;
    this.use('text');
    this.attr(this.stream, [2, 3]);
    gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, b.n / 5);
    b.n = 0;
  }
  /** Darkness under the instruments, so that they can be read above everything */
  private shade() {
    const { bg } = this.col, [l, r] = this.edge, soft = 46;
    const side = (x1: number, x2: number, a1: number, a2: number) => { for (const [x, y, a] of [[x1, 0, a1], [x2, 0, a2], [x1, this.h, a1], [x1, this.h, a1], [x2, 0, a2], [x2, this.h, a2]]) this.corner(x, y, bg, a, 0, 99); };
    if (l > 20) side(0, l - soft, 0.9, 0.86), side(l - soft, l + 6, 0.86, 0);
    if (r < this.w - 20 && this.at.scale > 0.4) side(r - 6, r + soft, 0, 0.86), side(r + soft, this.w, 0.86, 0.9);
    this.flush();
  }
}
