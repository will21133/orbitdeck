// Tabs with shells.
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import '@xterm/xterm/css/xterm.css';
import type { Source } from './types.ts';
import { alpha, type Theme } from './themes.ts';
import type { Settings } from './settings.ts';
import { L } from './i18n.ts';

interface Tab { key: number; id: number; term: Terminal; fit: FitAddon; box: HTMLElement; head: HTMLButtonElement; title: string; cwd: string; busy: boolean; news: boolean; over: boolean; named: boolean }
const MAC = /Mac/.test(navigator.platform);
const FONT = "'JetBrains Mono', 'SF Mono', Menlo, Consolas, 'PingFang SC', 'Microsoft YaHei', monospace";

export class Tabs {
  private src: Source;
  private bar: HTMLElement;
  private room: HTMLElement;
  private list: Tab[] = [];
  private now = -1;
  private keys = 0;
  private set: Settings;
  private theme: Theme;
  onempty = () => {};
  onsize = (_c: number, _r: number) => {};
  /** Hide where one is, for pictures */
  constructor(src: Source, bar: HTMLElement, room: HTMLElement, set: Settings, theme: Theme) {
    this.src = src;
    this.bar = bar;
    this.room = room;
    this.set = set;
    this.theme = theme;
    new ResizeObserver(() => this.fit()).observe(room);
    setInterval(() => void this.ask(), 2000);
  }
  private colours() {
    const t = this.theme;
    const n = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
    return { background: t.bg, foreground: t.ink, cursor: t.hot, cursorAccent: t.bg, selectionBackground: alpha(t.hot, 0.32), scrollbarSliderBackground: alpha(t.line, 0.14), scrollbarSliderHoverBackground: alpha(t.line, 0.3), ...Object.fromEntries(t.ansi.map((c, i) => [i < 8 ? n[i] : `bright${n[i - 8][0].toUpperCase()}${n[i - 8].slice(1)}`, c])) };
  }
  async add(dir?: string) {
    const from = this.list[this.now];
    const box = document.createElement('div');
    box.className = 'term';
    this.room.append(box);
    const term = new Terminal({ allowProposedApi: true, fontFamily: this.set.font ? `'${this.set.font.replace(/['\\]/g, '')}', ${FONT}` : FONT, fontSize: this.set.size, lineHeight: 1.22, cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2, scrollback: 10_000, theme: this.colours(), macOptionIsMeta: false, minimumContrastRatio: 3, drawBoldTextInBrightColors: false });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = '11';
    // Only with the key held: a click must not open a page by accident
    term.loadAddon(new WebLinksAddon((e, url) => { if ((e.metaKey || e.ctrlKey) && /^https?:\/\//i.test(url)) this.src.browse(url); }));
    const head = document.createElement('button');
    head.type = 'button';
    head.setAttribute('role', 'tab');
    head.innerHTML = '<i></i><span></span><u aria-hidden="true">×</u>';
    this.bar.append(head);
    const tab: Tab = { key: ++this.keys, id: 0, term, fit, box, head, title: L('shell', '终端'), cwd: '', busy: false, news: false, over: false, named: false };
    this.list.push(tab);
    head.onmousedown = (e) => { if (e.button === 1) e.preventDefault(), void this.close(tab); };
    head.onclick = (e) => ((e.target as HTMLElement).tagName === 'U' ? void this.close(tab) : this.show(this.list.indexOf(tab)));
    this.show(this.list.length - 1);
    term.open(box);
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      term.loadAddon(gl);
    } catch { /* it draws with elements instead */ }
    fit.fit();
    // The console of Windows asks where the cursor is before it does anything else, and that may happen before the
    // number of the new shell is known here: what is said until then is kept and handed over
    let early = '', shown = 0;
    term.onData((d) => { if (tab.over) { if (d === '\r') void this.close(tab); } else if (tab.id) this.src.write(tab.id, d); else early += d; });
    term.onResize(({ cols, rows }) => { if (tab.id) this.src.resize(tab.id, cols, rows); this.onsize(cols, rows); });
    term.onTitleChange((t) => {
      // Windows names a console after the path of its program: the program is enough
      const exe = t.match(/^(?:[^:\\]+: )?[A-Z]:\\.*\\([^\\]+?)(?:\.exe)?\s*$/i);
      t = exe ? (/^powershell$/i.test(exe[1]) ? 'PowerShell' : exe[1]) : t.trim();
      tab.named = !!t;
      if (t) tab.title = t.slice(0, 60);
      this.heads();
    });
    term.attachCustomKeyEventHandler((e) => !((e.metaKey && !e.ctrlKey && !e.altKey && !['Backspace', 'ArrowLeft', 'ArrowRight'].includes(e.key)) || (!MAC && e.ctrlKey && e.shiftKey && !e.altKey)));
    try {
      tab.id = await this.src.open({ cols: term.cols, rows: term.rows, cwd: dir || from?.cwd || undefined, shell: this.set.shell || undefined }, (b) => {
        term.write(b, () => { if (tab.id) this.src.drawn(tab.id, b.length); else shown += b.length; });
        if (this.list[this.now] !== tab && !tab.news) tab.news = true, this.heads();
      }, (code) => {
        tab.over = true;
        if (code === 0) return void this.close(tab);
        term.write(`\r\n\x1b[2m${L(`The shell has ended (${code}). Press Enter to close this tab.`, `终端已结束（${code}）。按回车关闭这个标签页。`)}\x1b[0m`);
      });
      if (early) this.src.write(tab.id, early);
      if (shown) this.src.drawn(tab.id, shown);
      this.src.resize(tab.id, term.cols, term.rows);
    } catch (e) {
      tab.over = true;
      term.write(`\x1b[31m${L('The shell could not be started', '终端启动失败')}: ${String((e as Error)?.message ?? e)}\x1b[0m\r\n${L('Choose another one in the settings.', '请在设置里换一个。')}`);
    }
    term.focus();
  }
  show(i: number) {
    if (!this.list[i]) return;
    this.now = i;
    this.list.forEach((t, k) => t.box.classList.toggle('on', k === i));
    this.list[i].news = false;
    this.heads();
    this.fit();
    this.list[i].term.focus();
  }
  /** Shows the tab in which something runs in this folder */
  async find(dir: string): Promise<boolean> {
    const l = await Promise.all(this.list.map((t) => (t.over ? null : this.src.info(t.id).catch(() => null))));
    const same = (a: string) => a.replace(/[\\/]+$/, '') === dir.replace(/[\\/]+$/, '');
    const i = l.findIndex((x) => x?.busy && (same(x.at) || same(x.cwd)));
    if (i < 0) return false;
    this.show(i);
    return true;
  }
  step(n: number) {
    if (this.list.length) this.show((this.now + n + this.list.length) % this.list.length);
  }
  async close(t = this.list[this.now]) {
    if (!t) return;
    if (!t.over && this.src.kind !== 'demo') {
      const i = await this.src.info(t.id).catch(() => null);
      if (i?.busy && !confirm(L(`“${i.name}” is still running. End it and close the tab?`, `“${i.name}”还在运行。结束它并关闭标签页？`))) return t.term.focus();
    }
    const k = this.list.indexOf(t);
    if (k < 0) return;
    if (!t.over) this.src.close(t.id);
    t.term.dispose();
    t.box.remove();
    t.head.remove();
    this.list.splice(k, 1);
    if (!this.list.length) { this.now = -1; return this.onempty(); }
    this.show(Math.min(this.now > k ? this.now - 1 : this.now, this.list.length - 1));
  }
  /** Names of what still runs, before the program is left */
  async running(): Promise<string[]> {
    const l = await Promise.all(this.list.filter((t) => !t.over).map((t) => this.src.info(t.id).catch(() => null)));
    return l.filter((x) => x?.busy).map((x) => x!.name);
  }
  private async ask() {
    const t = this.list[this.now];
    if (!t || t.over || document.hidden || !t.id) return;
    const i = await this.src.info(t.id).catch(() => null);
    if (!i) return;
    t.cwd = i.cwd;
    t.busy = i.busy;
    if (!t.named || i.busy) t.title = i.busy ? i.name : i.cwd.split(/[\\/]/).filter(Boolean).pop() || i.name;
    this.heads();
  }
  heads() {
    this.list.forEach((t, k) => {
      const [dot, name] = t.head.children as unknown as [HTMLElement, HTMLElement];
      dot.className = t.busy ? 'busy' : t.news ? 'news' : '';
      const s = this.set.quiet ? `${L('shell', '终端')} ${k + 1}` : t.title;
      if (name.textContent !== s) name.textContent = s;
      t.head.setAttribute('aria-selected', String(k === this.now));
    });
  }
  fit() {
    const t = this.list[this.now];
    if (t?.box.clientWidth && t.box.clientHeight > 20) t.fit.fit();
  }
  look(set: Settings, theme: Theme) {
    this.set = set;
    this.theme = theme;
    for (const t of this.list) {
      t.term.options.theme = this.colours();
      t.term.options.fontSize = set.size;
      t.term.options.fontFamily = set.font ? `'${set.font.replace(/['\\]/g, '')}', ${FONT}` : FONT;
    }
    this.heads();
    this.fit();
  }
  /** The window has come to a screen of another sharpness */
  redraw() {
    for (const t of this.list) t.term.clearTextureAtlas(), t.term.refresh(0, t.term.rows - 1);
    this.fit();
  }
  clear() {
    this.list[this.now]?.term.clear();
  }
  focus() {
    this.list[this.now]?.term.focus();
  }
  get current() {
    return this.list[this.now]?.term;
  }
}
