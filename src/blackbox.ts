// The strip of the last half hour. Drag it, and the whole deck shows that moment.
import type { Event, History, Source, Stats } from './types.ts';
import { alpha, type Theme } from './themes.ts';
import { bytes } from './panels.ts';
import { L } from './i18n.ts';

const SPAN = 30 * 60_000;
export class BlackBox {
  private src: Source;
  private box: HTMLElement;
  private canvas: HTMLCanvasElement;
  private note: HTMLElement;
  private data: History = { strip: [], events: [] };
  private theme: Theme;
  private end = Date.now();
  private busy = false;
  private want: number | null = null;
  /** The moment on show; null is now */
  at: number | null = null;
  onmoment: (s: Stats | null) => void = () => {};
  quiet = false;
  constructor(src: Source, box: HTMLElement, theme: Theme) {
    this.src = src;
    this.box = box;
    this.theme = theme;
    box.innerHTML = '<p><span></span><button type="button"></button></p><canvas tabindex="0" role="slider"></canvas>';
    this.canvas = box.querySelector('canvas')!;
    this.note = box.querySelector('span')!;
    box.querySelector('button')!.onclick = () => this.back();
    let held = false;
    const go = (e: PointerEvent) => { const r = this.canvas.getBoundingClientRect(); this.go(this.end - SPAN + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * SPAN); };
    this.canvas.onpointerdown = (e) => { held = true; this.canvas.setPointerCapture(e.pointerId); go(e); };
    this.canvas.onpointermove = (e) => { if (held) go(e); else this.hint(e); };
    this.canvas.onpointerup = this.canvas.onpointercancel = () => { held = false; };
    this.canvas.onpointerleave = () => { if (this.at === null) this.say(''); };
    this.canvas.onkeydown = (e) => { const n = ({ ArrowLeft: -10_000, ArrowRight: 10_000 } as Record<string, number>)[e.key]; if (n) e.preventDefault(), this.go((this.at ?? this.end) + n); };
    new ResizeObserver(() => this.draw()).observe(this.canvas);
    setInterval(() => void this.load(), 3000);
    setTimeout(() => void this.load(), 600);
    this.words();
  }
  words() {
    this.box.querySelector('button')!.textContent = L('Back to now', '回到现在');
    this.canvas.setAttribute('aria-label', L('The last 30 minutes', '最近 30 分钟'));
    this.say('');
  }
  look(t: Theme, quiet: boolean) {
    this.theme = t;
    this.quiet = quiet;
    this.words();
    this.draw();
  }
  private async load() {
    if (document.hidden) return;
    const d = await this.src.history().catch(() => null);
    if (!d) return;
    this.data = d;
    // While somebody looks at the past, it does not slip away under the finger
    if (this.at === null) this.end = Date.now();
    this.draw();
  }
  private say(s: string) {
    if (!s) {
      const e = this.data.events.at(-1);
      s = e && Date.now() - e.at < 180_000 ? this.tell(e) : L('Last 30 minutes. Drag to look back.', '最近 30 分钟，拖动可以回看');
    }
    if (this.note.textContent !== s) this.note.textContent = s;
  }
  private tell(e: Event) {
    const t = new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), app = this.quiet ? L('a program', '某个软件') : e.app;
    const n = Math.round(e.amount);
    return `${t}  ${e.kind === 'busy' ? L(`${app} took ${n}% of the processor`, `${app} 占用了 ${n}% 处理器`) : e.kind === 'grew' ? L(`${app} grew by ${bytes(e.amount)}`, `${app} 的内存涨了 ${bytes(e.amount)}`) : e.kind === 'started' ? L(`${app} was opened`, `打开了 ${app}`) : L(`${app} was closed, ${bytes(e.amount)} free again`, `关闭了 ${app}，腾出 ${bytes(e.amount)}`)}`;
  }
  private hint(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left;
    const n = this.data.events.map((q) => ({ q, d: Math.abs(((q.at - this.end + SPAN) / SPAN) * r.width - x) })).sort((a, b) => a.d - b.d)[0];
    if (this.at === null) this.say(n && n.d < 9 ? this.tell(n.q) : '');
  }
  go(at: number) {
    const first = this.data.strip[0]?.[0] ?? this.end;
    at = Math.min(this.end, Math.max(first, at));
    if (this.end - at < 4000) return this.back();
    this.at = at;
    this.box.classList.add('past');
    const near = this.data.events.filter((e) => Math.abs(e.at - at) < 20_000).at(-1);
    const m = Math.round((Date.now() - at) / 60_000);
    this.say(near ? this.tell(near) : `${new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}  ${m ? L(`${m} min ago`, `${m} 分钟前`) : L('just now', '刚才')}`);
    this.draw();
    this.want = at;
    void this.fetch();
  }
  private async fetch() {
    if (this.busy) return;
    this.busy = true;
    while (this.want !== null) {
      const t = this.want;
      this.want = null;
      const m = await this.src.moment(t).catch(() => null);
      if (m && this.at !== null) this.onmoment(m.stats);
    }
    this.busy = false;
  }
  back() {
    if (this.at === null) return;
    this.at = null;
    this.want = null;
    this.end = Date.now();
    this.box.classList.remove('past');
    this.say('');
    this.draw();
    this.onmoment(null);
  }
  private draw() {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio);
    if (!w || !h) return;
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
    const g = c.getContext('2d')!, T = this.theme, from = this.end - SPAN;
    g.scale(d, d);
    const X = (t: number) => ((t - from) / SPAN) * w, base = h - 5;
    g.strokeStyle = alpha(T.line, 0.28);
    g.beginPath(); g.moveTo(0, base + 0.5); g.lineTo(w, base + 0.5);
    for (let i = 0; i <= 6; i++) { const x = Math.min(w - 0.5, Math.round((w * i) / 6) + 0.5); g.moveTo(x, base); g.lineTo(x, base + 4); }
    g.stroke();
    const l = this.data.strip.filter((p) => p[0] >= from);
    if (l.length > 1) {
      const shape = (k: 1 | 2) => { g.beginPath(); l.forEach((p, i) => { const y = base - (p[k] / 100) * (base - 3); if (i) g.lineTo(X(p[0]), y); else g.moveTo(X(p[0]), y); }); };
      shape(1);
      g.lineTo(X(l.at(-1)![0]), base); g.lineTo(X(l[0][0]), base); g.closePath();
      g.fillStyle = alpha(T.hot, 0.42); g.fill();
      shape(1); g.strokeStyle = T.hot; g.lineWidth = 1; g.stroke();
      shape(2); g.strokeStyle = alpha(T.ink, 0.45); g.stroke();
    }
    for (const e of this.data.events) { if (e.at < from) continue; g.fillStyle = e.kind === 'busy' ? T.hot : e.kind === 'grew' ? T.warn : T.cool; g.beginPath(); g.arc(X(e.at), 4, 3, 0, 7); g.fill(); g.fillRect(X(e.at) - 0.5, 4, 1, base - 4); }
    if (this.at !== null) { g.fillStyle = alpha(T.bg, 0.55); g.fillRect(X(this.at), 0, w, base); g.fillStyle = T.ink; g.fillRect(X(this.at) - 1, 0, 2, h); }
  }
}
