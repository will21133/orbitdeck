// Names beside things. They are written once onto a sheet, and the graphics chip moves them.
const W = 300, H = 36, COLS = 3, ROWS = 12;
export interface Label { slot: number; key: string; w: number; h: number; on: number; left: boolean; used: number }
export class Labels {
  readonly sheet = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private all = new Map<string, Label>();
  private free: number[] = [];
  private d = 1;
  fresh = true;
  constructor() {
    this.g = this.sheet.getContext('2d')!;
    this.scale(1);
  }
  /** Everything has to be written again: another screen, other colours, a font that has just arrived */
  scale(d: number) {
    this.d = d;
    this.sheet.width = Math.round(W * COLS * d);
    this.sheet.height = Math.round(H * ROWS * d);
    this.free = Array.from({ length: COLS * ROWS }, (_, i) => i);
    for (const l of this.all.values()) l.key = '', l.slot = -1;
    this.fresh = true;
  }
  /** One line: name and a value beside it. Two lines: the second below. */
  write(id: string, name: string, value: string, c: { name: string; value: string; bg: string }, two: boolean, time: number): Label {
    let l = this.all.get(id);
    if (!l) this.all.set(id, (l = { slot: -1, key: '', w: 0, h: 0, on: 0, left: false, used: time }));
    l.used = time;
    const key = `${name}\n${value}\n${c.name}${c.value}${two}`;
    if (l.key === key) return l;
    if (l.slot < 0) {
      if (!this.free.length) for (const [k, x] of this.all) if (x !== l && time - x.used > 0.5 && x.slot >= 0) this.free.push(x.slot), this.all.delete(k);
      l.slot = this.free.pop() ?? -1;
      if (l.slot < 0) return l;
    }
    l.key = key;
    const g = this.g, x = (l.slot % COLS) * W, y = Math.floor(l.slot / COLS) * H;
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.clearRect(x, y, W, H);
    g.save();
    g.beginPath(); g.rect(x, y, W, H); g.clip();
    g.textBaseline = 'middle';
    g.shadowColor = c.bg;
    const font = "'B612','PingFang SC','Microsoft YaHei','Noto Sans CJK SC',system-ui,sans-serif";
    const put = (s: string, fx: number, fy: number, f: string, col: string, max: number) => {
      g.font = f;
      while (s.length > 2 && g.measureText(s).width > max) s = `${s.slice(0, -2)}…`;
      g.fillStyle = col;
      // Twice, so that the dark edge is strong enough above a bright star
      g.shadowBlur = 5 * this.d; g.fillText(s, x + fx, y + fy);
      g.shadowBlur = 2 * this.d; g.fillText(s, x + fx, y + fy);
      return g.measureText(s).width;
    };
    const a = put(name, 4, 10, `12.5px ${font}`, c.name, value && !two ? 200 : W - 10);
    const b = value ? put(value, two ? 4 : a + 10, two ? 26 : 10, two ? `11.5px 'JetBrains Mono',${font}` : `12px ${font}`, c.value, two ? W - 10 : W - a - 16) : 0;
    g.restore();
    l.w = (two ? Math.max(a, b) : a + (b ? b + 6 : 0)) + 8;
    l.h = two ? 34 : 19;
    this.fresh = true;
    return l;
  }
  /** Place on the sheet, from 0 to 1 */
  uv(l: Label): [number, number, number, number] {
    const x = (l.slot % COLS) / COLS, y = Math.floor(l.slot / COLS) / ROWS;
    return [x, y, x + l.w / (W * COLS), y + l.h / (H * ROWS)];
  }
}
