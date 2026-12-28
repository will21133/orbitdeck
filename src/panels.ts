// The instruments at both sides.
import type { Agent, Host, Stats } from './types.ts';
import { getLang, L } from './i18n.ts';
import type { Theme } from './themes.ts';
import type { Paint } from './system.ts';

export const bytes = (n: number, d = 1) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1000 && i < 4) n /= 1024, i++; return `${i < 2 || n >= 100 ? Math.round(n) : n.toFixed(d)} ${u[i]}`; };
export const span = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return d ? `${d} ${L(d > 1 ? 'days' : 'day', '天')} ${h} ${L('h', '小时')}` : h ? `${h} ${L('h', '小时')} ${m} ${L('min', '分')}` : `${m} ${L('min', '分钟')}`; };
const h = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };

export const KINDS: Record<string, string> = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', qwen: 'Qwen Code', opencode: 'opencode', aider: 'Aider', goose: 'Goose', cursor: 'Cursor', copilot: 'Copilot', amp: 'Amp', crush: 'Crush', droid: 'Droid', kimi: 'Kimi', kiro: 'Kiro', auggie: 'Auggie', openhands: 'OpenHands', plandex: 'Plandex' };

export class Panels {
  private left: HTMLElement;
  private right: HTMLElement;
  private e: Record<string, HTMLElement> = {};
  // What moves is painted into the large picture: these are the present heights, on their way to the measured ones
  private cores: number[] = [];
  private peaks: number[] = [];
  private level = { mem: 0, bat: 0, disks: [] as number[], apps: [] as number[] };
  private places: Record<string, DOMRect> | null = null;
  private lit = 0;
  private step = 0;
  private net: [number, number][] = [];
  private theme: Theme;
  private host: Host | null = null;
  private stats: Stats | null = null;
  private crew: Agent[] = [];
  private agents = true;
  quiet = false;
  onagent: (a: Agent) => void = () => {};
  onapp: (id: string) => void = () => {};
  onhover: (id: string | null) => void = () => {};
  colour: (id: string) => string | null = () => null;
  on = false;
  constructor(left: HTMLElement, right: HTMLElement, theme: Theme) {
    this.left = left;
    this.right = right;
    this.theme = theme;
    this.build();
    setInterval(() => this.clock(), 1000);
  }
  look(theme: Theme, quiet: boolean, agents: boolean) {
    this.theme = theme;
    this.quiet = quiet;
    this.agents = agents;
    this.build();
  }
  private build() {
    const s = (id: string, name: string, body: string) => `<section class="${id}"><h2>${name}<output data-e="${id}"></output></h2>${body}</section>`;
    this.left.innerHTML =
      `<section class="now"><time data-e="time"></time><p data-e="date"></p><p data-e="host"></p><p data-e="since"></p></section>` +
      s('cpu', L('Processor', '处理器'), '<div class="cores" data-e="cores"></div><p data-e="cpuName"></p>') +
      s('mem', L('Memory', '内存'), '<div class="bar" data-e="memBar"></div><p data-e="swap"></p><ul data-e="top"></ul>') +
      s('disk', L('Storage', '存储'), '<div data-e="disks"></div>') +
      s('power', L('Battery', '电池'), '<div class="bar thin" data-e="batBar"></div>');
    this.right.innerHTML = s('crew', L('Agents', 'AI 助手'), '<div data-e="list"></div>') + s('net', L('Network', '网络'), '<div class="trace" data-e="trace"></div><p class="flow"><span data-e="down"></span><span data-e="up"></span></p>');
    this.e = {};
    for (const x of [...this.left.querySelectorAll<HTMLElement>('[data-e]'), ...this.right.querySelectorAll<HTMLElement>('[data-e]')]) this.e[x.dataset.e!] = x;
    this.places = null;
    this.clock();
    if (this.host) this.about(this.host);
    if (this.stats) this.feed(this.stats, false);
    this.staff(this.crew);
  }
  private clock() {
    const d = new Date(), l = getLang() === 'zh' ? 'zh-CN' : 'en-GB';
    put(this.e.time, d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    put(this.e.date, d.toLocaleDateString(l, { weekday: 'long', day: 'numeric', month: 'long' }));
  }
  about(x: Host) {
    this.host = x;
    put(this.e.cpuName, x.cpu ? `${x.cpu}` : '');
  }
  feed(s: Stats, fresh = true) {
    this.stats = s;
    const e = this.e;
    put(e.host, this.quiet || !this.host ? '' : this.host.name.replace(/\.local$/, ''));
    put(e.since, `${L('Up for', '已开机')} ${span(s.uptime)}`);
    put(e.cpu, `${Math.round(s.cpu)}%${s.temp ? ` · ${Math.round(s.temp)}°` : ''}`);
    const mem = s.memUsed / (s.memTotal || 1);
    put(e.mem, `${Math.round(mem * 100)}%`);
    this.largest(s);
    put(e.swap, `${bytes(s.memUsed)} ${L('of', '/')} ${bytes(s.memTotal, 0)}${s.swapUsed > 2e8 ? ` · ${L('swap', '交换')} ${bytes(s.swapUsed)}` : ''}`);
    put(e.disk, s.read + s.write > 5e4 ? `${bytes(s.read + s.write, 0)}/s` : '');
    if (e.disks.children.length !== s.disks.length) e.disks.replaceChildren(...s.disks.map(() => { const r = h('div', 'drive'); r.innerHTML = '<p><span></span><span></span></p><div class="bar hair"></div>'; return r; })), (this.places = null);
    s.disks.forEach((d, i) => {
      const r = e.disks.children[i], [a, b] = r.querySelectorAll('span');
      put(a as HTMLElement, this.quiet ? `${L('Drive', '磁盘')} ${i + 1}` : d.name === 'System' ? L('System', '系统盘') : d.name);
      put(b as HTMLElement, `${bytes(d.total - d.used, 0)} ${L('free', '可用')}`);
    });
    const power = this.left.querySelector('.power')!;
    if (power.hasAttribute('hidden') === !!s.battery) power.toggleAttribute('hidden', !s.battery), (this.places = null);
    if (s.battery) {
      put(e.power, `${Math.round(s.battery.charge)}%${s.battery.charging ? ` · ${L('charging', '充电中')}` : ''}`);
    }
    if (fresh) this.net.push([s.down, s.up]), this.net.splice(0, this.net.length - 62), (this.step = 0);
    put(e.down, `↓ ${bytes(s.down)}/s`);
    put(e.up, `↑ ${bytes(s.up)}/s`);
    // A line that has just been filled moves everything below it
    this.places = null;
  }
  /** The programs that hold the most, each with the colour it has in the picture */
  private largest(s: Stats) {
    const l = [...s.apps].sort((a, b) => b.mem - a.mem).slice(0, 6), ul = this.e.top;
    while (ul.children.length < l.length) {
      const li = h('li'), b = h('button') as HTMLButtonElement;
      b.type = 'button';
      b.append(h('i'), h('span'), h('span'));
      b.onclick = () => this.onapp(b.dataset.id!);
      b.onpointerenter = () => this.onhover(b.dataset.id!);
      b.onpointerleave = () => this.onhover(null);
      li.append(b);
      ul.append(li);
      this.places = null;
    }
    while (ul.children.length > l.length) ul.lastElementChild!.remove();
    l.forEach((a, i) => {
      const b = ul.children[i].firstElementChild as HTMLButtonElement, [dot, name, mem] = b.children as unknown as HTMLElement[];
      b.dataset.id = a.id;
      dot.style.background = this.colour(a.id) ?? 'transparent';
      put(name, this.quiet ? '•••••' : a.name);
      put(mem, bytes(a.mem));
    });
  }
  /** The page has another size */
  moved() {
    this.places = null;
  }
  /** Paints everything that moves. The places are asked for only when something may have changed. */
  paint = (add: Paint, dt: number) => {
    this.lit += ((this.on ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 2.2));
    const s = this.stats, T = this.theme, o = this.lit;
    if (!s || o < 0.02) return;
    if (!this.places) {
      this.places = {};
      for (const k of ['cores', 'memBar', 'batBar', 'trace']) if (this.e[k].offsetParent) this.places[k] = this.e[k].getBoundingClientRect();
      [...this.e.disks.querySelectorAll<HTMLElement>('.bar')].forEach((x, i) => { if (x.offsetParent) this.places![`disk${i}`] = x.getBoundingClientRect(); });
    }
    const at = this.places, k = 1 - Math.exp(-dt * 5), go = (a: number, b: number) => (Number.isFinite(a) ? a + (b - a) * k : b);
    if (at.cores) {
      const r = at.cores, n = s.cores.length, gap = n > 16 ? 1 : 3, w = Math.min(24, (r.width - gap * (n - 1)) / n), rows = 14, rh = r.height / rows;
      s.cores.forEach((v, i) => {
        const c = (this.cores[i] = go(this.cores[i], v / 100));
        this.peaks[i] = Math.max(c, (this.peaks[i] ?? 0) - dt * 0.12);
        const x = r.x + i * (w + gap);
        // Small steps like on an instrument, the uppermost lit one only in part
        for (let j = 0; j < rows; j++) { const f = Math.min(1, Math.max(0, c * rows - j)), y = r.bottom - (j + 1) * rh; add(x, y + 1, w, rh - 1.5, T.line, 0.085 * o); if (f > 0) add(x, y + 1, w, rh - 1.5, j >= rows - 2 ? T.warn : T.hot, (0.42 + 0.52 * (j / rows)) * f * o); }
        add(x, r.bottom - Math.max(1, this.peaks[i] * r.height) - 0.5, w, 1.5, T.ink, 0.9 * o);
      });
    }
    const bar = (r: DOMRect | undefined, v: number, c: string, a: number) => { if (!r) return; add(r.x, r.y, r.width, r.height, T.line, 0.1 * o); add(r.x, r.y, r.width * v, r.height, c, a * o); };
    if (at.memBar) {
      const r = at.memBar, total = s.memTotal || 1;
      this.level.mem = go(this.level.mem, s.memUsed / total);
      add(r.x, r.y, r.width, r.height, T.line, 0.1 * o);
      add(r.x, r.y, r.width * this.level.mem, r.height, T.ink, 0.34 * o);
      // The shares of the largest, in their colours
      const l = [...s.apps].sort((a, b) => b.mem - a.mem).slice(0, 6);
      let x = r.x;
      l.forEach((a, i) => { const f = (this.level.apps[i] = go(this.level.apps[i], a.mem / total)), w = Math.min(r.width * f, r.x + r.width * this.level.mem - x); if (w > 1) add(x, r.y, w - 1, r.height, this.colour(a.id) ?? T.dim, 0.95 * o), (x += w); });
    }
    s.disks.forEach((d, i) => { const v = (this.level.disks[i] = go(this.level.disks[i], d.used / (d.total || 1))); bar(at[`disk${i}`], v, v > 0.92 ? T.warn : T.ink, 0.8); });
    if (s.battery) this.level.bat = go(this.level.bat, s.battery.charge / 100), bar(at.batBar, this.level.bat, s.battery.charge < 20 && !s.battery.charging ? T.warn : T.ink, 0.8);
    if (at.trace) {
      // By powers of ten: a whisper and a download can both be seen
      const r = at.trace, f = (b: number) => Math.max(0, Math.min(1, Math.log10(Math.max(1, b) / 300) / 5.4)), mid = r.y + r.height * 0.6, n = 60, w = r.width / n;
      this.step = Math.min(1, this.step + dt);
      this.net.forEach((v, i) => {
        const x = r.right - (this.net.length - i - 1 + this.step) * w, a = (0.2 + 0.7 * (i / this.net.length)) * o * Math.min(1, Math.max(0, (x - r.x) / 24));
        if (x < r.x || x > r.right - 1) return;
        const d = f(v[0]) * (mid - r.y - 1), u = f(v[1]) * (r.bottom - mid - 2);
        add(x, mid - d - 0.5, w - 1.2, d, T.cool, a);
        add(x, mid + 1.5, w - 1.2, u, T.hot, a);
      });
      add(r.x, mid, r.width, 1, T.line, 0.24 * o);
    }
  };
  staff(l: Agent[]) {
    this.crew = l;
    const box = this.e.list;
    this.right.querySelector('.crew')!.toggleAttribute('hidden', !this.agents);
    const main = l.filter((a) => !a.parent || !l.some((b) => b.id === a.parent)).sort((a, b) => Number(b.state === 'waiting') - Number(a.state === 'waiting') || b.last - a.last).slice(0, 4);
    const work = l.filter((a) => a.state === 'working').length;
    put(this.e.crew, work ? `${work} ${L('at work', '在工作')}` : '');
    if (!main.length) return void (box.innerHTML = `<p class="none">${L('AI coding tools appear here while they work: Claude Code, Codex, Gemini CLI and a dozen more.', 'AI 编程工具干活时会出现在这里：Claude Code、Codex、Gemini CLI 等十几种。')}</p>`);
    const rows = main.map((a, i) => {
      const r = (box.children[i]?.classList.contains('agent') ? box.children[i] : h('article', 'agent')) as HTMLElement;
      const sub = l.filter((b) => b.parent === a.id && b.state === 'working').length;
      const name = this.quiet ? `${L('Project', '项目')} ${i + 1}` : a.project || KINDS[a.kind] || a.kind;
      const state = a.state === 'waiting' ? L('needs you', '在等你') : a.state === 'working' ? (sub ? `${L('with', '带着')} ${sub} ${L('helpers', '个帮手')}` : L('working', '工作中')) : a.state === 'present' ? L('open', '开着') : L('resting', '休息中');
      const steps = a.steps.slice(-5).map((s) => `${s.tool}\u0000${this.quiet ? '' : s.target}`);
      const sig = JSON.stringify([name, state, a.model, steps, Math.round(a.tokens / 100)]);
      if (r.dataset.sig !== sig) {
        const old = r.dataset.n ?? '';
        r.dataset.sig = sig;
        r.dataset.n = String(a.count);
        r.className = `agent ${a.state}`;
        r.replaceChildren();
        const top = h('header');
        top.append(h('b', '', name), h('em', '', state));
        const ol = h('ol');
        steps.forEach((s, k) => { const [t, g] = s.split('\u0000'); const li = h('li', k === steps.length - 1 && old !== String(a.count) ? 'new' : ''); li.append(h('span', '', t), h('span', '', g)); ol.append(li); });
        r.onclick = () => this.onagent(a);
        r.title = L('Go to its terminal. Tokens: written since Orbitdeck began to follow it.', '点击跳到它的终端。token 数从 Orbitdeck 开始跟踪时算起。');
        r.append(top, ol, h('p', '', [KINDS[a.kind] ?? a.kind, a.model.replace(/^claude-/, '').replace(/-\d{8}$/, ''), a.tokens ? `${a.tokens >= 1000 ? `${(a.tokens / 1000).toFixed(a.tokens < 1e4 ? 1 : 0)}k` : a.tokens} ${L('tokens', 'token')}` : ''].filter(Boolean).join(' · ')));
      }
      return r;
    });
    if (rows.length !== box.children.length || rows.some((r, i) => box.children[i] !== r)) box.replaceChildren(...rows);
  }
}
