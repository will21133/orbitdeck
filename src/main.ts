import '@fontsource/b612/latin-400.css';
import '@fontsource/b612/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './style.css';
import { connect } from './source.ts';
import { StarSystem, WORLDS, type World } from './system.ts';
import { bytes, KINDS, Panels, span } from './panels.ts';
import { BlackBox } from './blackbox.ts';
import { Ask } from './ask.ts';
import { Tabs } from './terminal.ts';
import { load, save, type Settings } from './settings.ts';
import { themeOf, THEMES, type Theme } from './themes.ts';
import { L, setLang } from './i18n.ts';
import type { Agent, App, Stats } from './types.ts';
import type { Visitor } from './visit.ts';

const $ = <E extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E;
const set: Settings = load();
const testing = '__SELFTEST' in window;
if (testing) set.shell = /Win/.test(navigator.platform) ? '' : '/bin/sh';
const q = new URLSearchParams(location.search);
if (q.get('theme')) set.theme = q.get('theme')!;
if (q.get('world')) set.world = q.get('world')!;
if (q.get('mode')) set.mode = q.get('mode') as Settings['mode'];
if (q.get('lang')) set.lang = q.get('lang') as Settings['lang'];
setLang(set.lang);
const src = await connect();
document.documentElement.dataset.kind = src.kind;
document.documentElement.toggleAttribute('data-mac', /Mac/.test(navigator.platform));
const mac = /Mac/.test(navigator.platform);

function paint(t: Theme) {
  const r = document.documentElement.style;
  for (const k of ['bg', 'ink', 'dim', 'line', 'hot', 'cool', 'warn'] as const) r.setProperty(`--${k}`, t[k]);
}
let theme = themeOf(set.theme);
paint(theme);

const deck = $('#deck');
deck.innerHTML = `<div class="drag" data-tauri-drag-region></div><aside class="left"></aside><main><div class="strip"></div><div class="tabs"><div class="list" role="tablist"></div><button type="button" class="tool plus"></button><span data-tauri-drag-region></span><button type="button" class="tool ask"></button><button type="button" class="tool world"></button><button type="button" class="tool mode"></button><button type="button" class="tool gear"></button></div><div class="room"></div></main><aside class="right"><div class="port"></div></aside><div class="card" hidden></div><div class="hails" role="status"></div><div class="askbox" hidden></div>`;
const panels = new Panels($('.left'), (() => { const d = document.createElement('div'); d.className = 'stack'; $('.right').append(d); return d; })(), theme);
const space = new StarSystem($('#space') as HTMLCanvasElement, theme);
space.instruments = (add, dt) => { if (!away) panels.paint(add, dt); };
panels.colour = (id) => space.colour(id);
panels.onhover = (id) => { space.hover = id; };
panels.onapp = (id) => { if (!space.choose(id)) card(null); };
const box = new BlackBox(src, $('.strip'), theme);
const ask = new Ask(src, $('.askbox'));
const tabs = new Tabs(src, $('.tabs .list'), $('.room'), set, theme);
let stats: Stats | null = null;
let crew: Agent[] = [];
let chosen: string | null = null;

function words() {
  const key = mac ? '⌘' : 'Ctrl+Shift+';
  const svg = (d: string) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ICONS: Record<string, string> = {
    plus: svg('<path d="M8 3v10M3 8h10"/>'),
    ask: svg('<path d="M2.500 4.500a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4.500a2 2 0 0 1-2 2H7.500L4.500 13.700V11a2 2 0 0 1-2-2z"/><path d="M6.300 5.600c.200-1.700 3.300-1.600 3.200.100 0 1-1.400 1-1.500 2M8 9.200v.050"/>'),
    world: svg('<circle cx="8" cy="8" r="2.700"/><ellipse cx="8" cy="8" rx="6.600" ry="2.500" transform="rotate(-24 8 8)"/>'),
    grow: svg('<path d="M9.500 2.500h4v4M13.500 2.500L9 7M6.500 13.500h-4v-4M2.500 13.500L7 9"/>'),
    shrink: svg('<path d="M13 7H9V3M9 7l4.500-4.500M3 9h4v4M7 9l-4.500 4.500"/>'),
    gear: svg('<path d="M2 4.500h5M11 4.500h3M2 11.500h3M9 11.500h5"/><circle cx="9" cy="4.500" r="1.900"/><circle cx="7" cy="11.500" r="1.900"/>'),
  };
  const label: [string, string, string][] = [['plus', 'plus', `${L('New tab', '新标签页')} (${key}T)`], ['ask', 'ask', `${L('Ask about this computer', '问问这台电脑')} (${key}J)`], ['world', 'world', `${L('Next world', '换一个世界')} (${mac ? '⌘⇧E' : 'Ctrl+Shift+O'})`], ['mode', set.mode === 'bridge' ? 'grow' : 'shrink', `${set.mode === 'bridge' ? L('Larger terminal', '放大终端') : L('Larger picture', '放大画面')} (${key}E)`], ['gear', 'gear', `${L('Settings', '设置')} (${key},)`]];
  for (const [c, icon, text] of label) {
    const b = $<HTMLButtonElement>(`.tool.${c}`);
    b.innerHTML = ICONS[icon];
    b.title = text;
    b.setAttribute('aria-label', text);
  }
  space.text = { waiting: L('needs you', '在等你') };
}
/** On the web page somebody looks at a GitHub account instead of this computer */
let away = false;
let visitor: Visitor | null = null;
/** Where the star stands follows from the room that the terminal leaves */
function place(now = false) {
  const w = innerWidth, h = innerHeight;
  if (away && visitor?.pair) return visitor.halves(w, h, now);
  space.resize(w, h);
  panels.moved();
  const l = $('.left').offsetWidth, r = $('.right').offsetWidth;
  space.edge = [l, w - r];
  space.tilt = 0.34;
  if (set.mode === 'bridge' && !away) {
    const top = $('main').offsetTop;
    if (visitor && w < h * 0.8) {
      // On a phone one looks from above: the picture is as wide as the screen
      space.tilt = 0.62;
      space.least = 0.2;
      return space.place({ cx: w / 2, cy: 130 + (top - 184) / 2, scale: Math.min(w / 1010, (top - 190) / 700) }, now), space.refill();
    }
    space.least = 0.4;
    const room = w - l - r;
    space.place({ cx: l + room / 2, cy: (top - 40) * 0.53 + (visitor ? 22 : 0), scale: Math.max(0.3, Math.min(1.5, (top - (visitor ? 88 : 40)) / 520, (room + Math.min(l, r) * 1.3) / 1240)) }, now);
  } else if (away) {
    const f = visitor!.frame(w, h);
    space.edge = [0, w];
    space.tilt = f.tilt;
    space.place(f, now);
  } else {
    const p = $('.port').getBoundingClientRect();
    space.place(r ? { cx: p.left + p.width / 2, cy: p.top + p.height / 2, scale: 0.21 } : { cx: w / 2, cy: h / 2, scale: 1 }, now);
  }
  space.refill();
}
function mode() {
  document.documentElement.dataset.mode = set.mode;
  words();
  place();
  requestAnimationFrame(() => tabs.fit());
  card(null);
}
function look() {
  theme = themeOf(set.theme);
  paint(theme);
  space.setTheme(theme);
  space.calm = set.calm;
  space.quiet = set.quiet;
  space.world = WORLDS.includes(set.world as World) ? (set.world as World) : 'stars';
  document.documentElement.toggleAttribute('data-calm', set.calm);
  document.documentElement.toggleAttribute('data-quiet', set.quiet);
  panels.look(theme, set.quiet, set.agents);
  tabs.look(set, theme);
  box.look(theme, set.quiet);
  if (!set.agents) crew = [], space.crew([]);
  pace();
  words();
  visitor?.words();
}
function keep() { save(set); }

function card(a: { app: App; x: number; y: number } | null) {
  const c = $('.card');
  chosen = a?.app.id ?? null;
  c.hidden = !a;
  if (!a) return;
  const { app } = a;
  c.replaceChildren();
  const add = (t: string, s: string) => { const e = document.createElement(t); e.textContent = s; c.append(e); };
  add('h3', app.system ? L('The operating system', '操作系统') : app.name);
  const dl = document.createElement('dl');
  for (const [k, v] of [[L('Processor', '处理器'), `${app.cpu.toFixed(1)}%`], [L('Memory', '内存'), bytes(app.mem)], [L('Processes', '进程'), String(app.procs)], [L('Running for', '已运行'), span(app.age)]]) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = k; d.textContent = v; dl.append(t, d); }
  c.append(dl);
  const w = 224, x = a.x + 26 + w > innerWidth ? a.x - w - 26 : a.x + 26;
  c.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(40, Math.min(innerHeight - 190, a.y - 40))}px)`;
}
space.onpick = card;
/** To the tab in which this agent works. Is it somewhere else, its folder can be opened here. */
async function visit(a: Agent) {
  if (a.dir && (await tabs.find(a.dir))) return;
  const c = $('.card');
  c.hidden = false;
  chosen = `agent ${a.id}`;
  c.replaceChildren();
  const h = document.createElement('h3'), p = document.createElement('p');
  h.textContent = a.project || KINDS[a.kind] || a.kind;
  p.textContent = L(`${KINDS[a.kind] ?? a.kind} runs in another window, not in Orbitdeck.`, `${KINDS[a.kind] ?? a.kind} 运行在别的窗口里，不在 Orbitdeck 中。`);
  c.append(h, p);
  if (a.dir && src.kind !== 'demo') { const b = document.createElement('button'); b.type = 'button'; b.className = 'act'; b.textContent = L('Open a terminal in its folder', '在它的文件夹里打开终端'); b.onclick = () => { card(null); void tabs.add(a.dir); }; c.append(b); }
  const r = $('.right').getBoundingClientRect();
  c.style.transform = `translate(${(r.width ? r.left : innerWidth) - 240}px, 60px)`;
}
space.onship = (a) => void visit(a);
panels.onagent = (a) => void visit(a);
space.onstar = () => void ask.show();

function hail(from: string, text: string, urgent: boolean) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = urgent ? 'urgent' : '';
  const f = document.createElement('b'), t = document.createElement('span');
  f.textContent = from || L('An AI tool', 'AI 助手');
  t.textContent = text;
  b.append(f, t);
  b.onclick = () => b.remove();
  $('.hails').append(b);
  while ($('.hails').children.length > 3) $('.hails').firstElementChild!.remove();
  if (!urgent) setTimeout(() => b.remove(), 14_000);
  if (set.chime) chime();
  space.flash(0.4);
}
src.on('hail', (x) => {
  if (x.do === 'tell') return hail(x.from, x.text, x.urgent);
  if (x.do === 'point') return space.mark(x.app, x.note);
  if (x.world) set.world = x.world;
  if (x.theme) set.theme = x.theme;
  if (x.world || x.theme) keep(), look();
  if (x.ago !== null) { if (x.ago > 0) box.go(Date.now() - x.ago * 60_000); else box.back(); }
});
ask.onnames = (l) => { space.unmark(); for (const n of l) { const a = shown?.apps.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (a) space.mark(a.id, '', 60); } };
ask.onclose = () => { space.unmark(); tabs.focus(); };
let shown: Stats | null = null;
function show(s: Stats, fresh: boolean) {
  shown = s;
  panels.feed(s, fresh);
  if (space.lit && !away) space.feed(s);
}
box.onmoment = (s) => {
  document.documentElement.toggleAttribute('data-past', !!s);
  if (s) show(s, false), space.crew([]);
  else if (stats) show(stats, false), space.crew(crew.filter(flies));
};
const flies = (a: Agent) => a.state !== 'idle';

function settings() {
  document.querySelector('dialog')?.remove();
  const d = document.createElement('dialog');
  const opt = (k: keyof Settings, l: [string, string][]) => `<span class="seg" data-k="${k}">${l.map(([v, n]) => `<button type="button" value="${v}" aria-pressed="${String(set[k]) === v}">${n}</button>`).join('')}</span>`;
  const on: [string, string][] = [['true', L('On', '开')], ['false', L('Off', '关')]];
  const row = (n: string, c: string, note = '') => `<div class="row"><div>${n}${note ? `<small>${note}</small>` : ''}</div>${c}</div>`;
  d.innerHTML = `<h2>${L('Settings', '设置')}</h2>` +
    `<div class="looks">${THEMES.map((t) => `<button type="button" data-theme="${t.id}" aria-pressed="${t.id === set.theme}" style="--a:${t.star[1]};--b:${t.bg};--c:${t.ink}"><i></i>${L(...t.name)}</button>`).join('')}</div>` +
    row(L('World', '世界'), opt('world', [['stars', L('Star system', '星系')], ['abyss', L('Deep sea', '深海')], ['city', L('Night city', '夜城')]])) +
    row(L('Text size', '文字大小'), `<input type="number" data-k="size" min="9" max="28" value="${set.size}">`) +
    row(L('Font of the terminal', '终端字体'), `<input type="text" data-k="font" placeholder="JetBrains Mono" spellcheck="false">`, L('Any monospaced font on this computer', '电脑上任意等宽字体')) +
    (src.kind === 'demo' ? '' : row('Shell', `<input type="text" data-k="shell" placeholder="${L('your usual one', '系统默认')}" spellcheck="false">`, L('For new tabs', '对新标签页生效'))) +
    row(L('Show AI agents', '显示 AI 助手'), opt('agents', on), L('Claude Code, Codex, Gemini CLI and Qwen Code with every step, others by their process. Only tools and file names are read, never the conversation', 'Claude Code、Codex、Gemini CLI、Qwen Code 能看到每一步，其他工具只看是否在运行。只读工具名和文件名，不读对话内容')) +
    row(L('Sound when an agent needs you', 'AI 助手等你时提示音'), opt('chime', on)) +
    row(L('Little motion', '减少动画'), opt('calm', on)) +
    row(L('60 pictures per second', '每秒 60 帧'), opt('smooth', on), L('Smoother, but uses more power. Otherwise 30.', '更流畅，也更耗电。关闭时为 30 帧。')) +
    row(L('Hide names', '隐藏名称'), opt('quiet', on), L('For pictures and streams', '截图或直播时用')) +
    (src.kind === 'demo' ? '' : row(L('Let AI tools use Orbitdeck', '让 AI 使用 Orbitdeck'), `<span class="seg"><button type="button" data-copy="claude">Claude Code</button><button type="button" data-copy="codex">Codex</button><button type="button" data-copy="json">JSON</button></span>`, L('Copies the line that connects it. Then it can see how the computer is doing, leave you messages and point at programs. It can neither type into your terminals nor end anything.', '点击复制连接命令，粘贴到终端运行。之后它能查看电脑状态、给你留言、标记软件，但不能在终端里打字，也不能结束任何程序。'))) +
    row(L('Language', '语言'), opt('lang', [['en', 'English'], ['zh', '中文']])) +
    `<footer><button type="button" class="done" autofocus>${L('Done', '完成')}</button></footer>`;
  for (const k of ['font', 'shell'] as const) { const i = $<HTMLInputElement>(`[data-k=${k}]`, d); if (i) i.value = set[k]; }
  d.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (e.target === d || b?.classList.contains('done')) return d.close();
    if (!b) return;
    if (b.dataset.copy) {
      const name = b.textContent, c = b.dataset.copy;
      void src.path().then((p) => navigator.clipboard.writeText(c === 'json' ? JSON.stringify({ mcpServers: { orbitdeck: { command: p, args: ['mcp'] } } }, null, 2) : `${c} mcp add ${c === 'claude' ? '--scope user ' : ''}orbitdeck -- "${p}" mcp`)).then(() => { b.textContent = L('Copied', '已复制'); setTimeout(() => (b.textContent = name), 1500); }, () => { b.textContent = L('Failed', '复制失败'); });
      return;
    }
    if (b.dataset.theme) set.theme = b.dataset.theme;
    const k = (b.closest('.seg') as HTMLElement | null)?.dataset.k as keyof Settings | undefined;
    if (k) (set as any)[k] = b.value === 'true' ? true : b.value === 'false' ? false : b.value;
    for (const x of b.parentElement!.querySelectorAll('button')) if (!x.classList.contains('done')) x.setAttribute('aria-pressed', String(x === b));
    keep();
    if (k === 'lang') { setLang(set.lang); look(); d.remove(); return settings(); }
    look();
  });
  d.addEventListener('change', (e) => {
    const i = e.target as HTMLInputElement, k = i.dataset.k as 'size' | 'font' | 'shell';
    if (k === 'size') set.size = Math.min(28, Math.max(9, Math.round(Number(i.value) || 13)));
    else set[k] = i.value.trim();
    keep();
    look();
  });
  d.addEventListener('close', () => (d.remove(), tabs.focus()));
  document.body.append(d);
  d.showModal();
}

async function leave() {
  const l = await tabs.running();
  if (l.length && !confirm(L(`Still running: ${l.join(', ')}. Quit all the same?`, `还在运行：${l.join('、')}。仍然退出？`))) return;
  src.leave();
}
const DO: Record<string, () => void> = {
  new: () => void tabs.add(), close: () => void tabs.close(), next: () => tabs.step(1), previous: () => tabs.step(-1), clear: () => tabs.clear(), settings, quit: () => void leave(),
  mode: () => { set.mode = set.mode === 'bridge' ? 'work' : 'bridge'; keep(); mode(); },
  ask: () => (ask.open ? ask.close() : void ask.show()),
  world: () => { set.world = WORLDS[(WORLDS.indexOf(set.world as World) + 1) % WORLDS.length]; keep(); look(); },
  quiet: () => { set.quiet = !set.quiet; keep(); look(); },
  bigger: () => { set.size = Math.min(28, set.size + 1); keep(); tabs.look(set, theme); },
  smaller: () => { set.size = Math.max(9, set.size - 1); keep(); tabs.look(set, theme); },
};
src.on('command', (c) => DO[c]?.());
// On a Mac the menu of the app has these keys. Elsewhere there is no menu, because Ctrl+C, Ctrl+W and the like belong to the shell:
// everything is on Ctrl+Shift.
const KEYS: Record<string, string> = { KeyT: 'new', KeyW: 'close', BracketRight: 'next', BracketLeft: 'previous', KeyK: 'clear', KeyE: 'mode', KeyO: 'world', KeyJ: 'ask', KeyH: 'quiet', Equal: 'bigger', Minus: 'smaller', Comma: 'settings', KeyQ: 'quit' };
addEventListener('keydown', (e) => {
  if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || !e.shiftKey || e.altKey) return;
  if (/^Digit[1-9]$/.test(e.code)) return e.preventDefault(), tabs.show(Number(e.code[5]) - 1);
  if (mac && src.kind === 'app') return;
  if (!mac && e.code === 'KeyC') { const t = tabs.current?.getSelection(); if (t) e.preventDefault(), void navigator.clipboard.writeText(t); return; }
  // A browser keeps some of these for itself
  const c = mac ? ({ KeyE: e.shiftKey ? 'world' : 'mode', KeyJ: 'ask', KeyK: 'clear', Comma: 'settings' } as Record<string, string>)[e.code] : KEYS[e.code];
  if (c) e.preventDefault(), e.stopPropagation(), DO[c]();
}, true);
$('.plus').onclick = DO.new;
$('.mode').onclick = DO.mode;
$('.gear').onclick = settings;
$('.ask').onclick = () => DO.ask();
$('.world').onclick = () => DO.world();
tabs.onempty = () => (src.kind === 'app' ? src.leave() : void tabs.add());

addEventListener('resize', () => place());
(function sharpness() {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { place(true); box.look(theme, set.quiet); requestAnimationFrame(() => tabs.redraw()); sharpness(); }, { once: true });
})();
new ResizeObserver(() => place()).observe($('main'));
addEventListener('pointermove', (e) => { const free = !(e.target as HTMLElement).closest?.('main, aside, dialog, .card, .askbox, .hails, .visit'); const t = visitor?.under(e.clientX, e.clientY) ?? { s: space, x: e.clientX, y: e.clientY }; t.s.point(t.x, free ? t.y : null); document.body.style.cursor = free && t.s.hover ? 'pointer' : ''; });
deck.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('main, aside, .card, .askbox, .hails, .visit')) { const t = visitor?.under(e.clientX, e.clientY) ?? { s: space, x: e.clientX, y: e.clientY }; if (!t.s.pick(t.x, t.y)) card(null); tabs.focus(); } });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog')) return;
  // Escape belongs to the shell, unless something else is open
  if (ask.open) ask.close();
  else if (chosen) card(null);
  else if (box.at !== null) box.back();
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);

src.on('host', (h) => panels.about(h));
src.on('stats', (s) => { stats = s; if (box.at === null) show(s, true); });
let waiting = new Set<string>();
src.on('agents', (l) => {
  if (!set.agents) return;
  crew = l;
  const w = new Set(l.filter((a) => a.state === 'waiting' && !a.parent).map((a) => a.id));
  if (set.chime && [...w].some((x) => !waiting.has(x)) && l.some((a) => waiting !== null && a.last > Date.now() - 15_000)) chime();
  waiting = w;
  panels.staff(l);
  if (space.lit && box.at === null && !away) space.crew(l.filter(flies));
});
function chime() {
  const a = new AudioContext(), t = a.currentTime;
  for (const [f, d] of [[659, 0], [988, 0.13]]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.07, t + d + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.7); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + 0.75); }
  setTimeout(() => void a.close(), 1200);
}

// Nobody looks: nothing is drawn and hardly anything is asked
function pace() {
  space.sleep(document.hidden);
  visitor?.sleep(document.hidden);
  src.pace(document.hidden ? 0 : document.hasFocus() ? 1000 : 2000, set.agents);
}
for (const e of ['visibilitychange', 'focus', 'blur']) (e === 'visibilitychange' ? document : window).addEventListener(e, pace);
// The page is woken only as often as there is something to draw: a screen with 120 pictures a second does not cost four times as much
let last = 0, touched = performance.now();
for (const e of ['pointermove', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
/** Slower on battery and when nobody has touched anything for three minutes. Who has chosen 60 gets 60. */
const speed = () => (!document.hasFocus() && src.kind === 'app' ? 12 : performance.now() - touched > 180_000 ? 20 : set.smooth ? 60 : stats?.battery && !stats.battery.charging && src.kind === 'app' ? 20 : 30);
const loop = (t: number) => {
  const fps = speed(), every = 1000 / fps;
  if (t - last < every - 3) return void requestAnimationFrame(loop);
  last = t;
  space.tick(t, fps);
  visitor?.tick(t, fps);
  if (document.hidden) return void setTimeout(() => requestAnimationFrame(loop), 400);
  if (every > 20) setTimeout(() => requestAnimationFrame(loop), every - 9);
  else requestAnimationFrame(loop);
};

if (src.kind === 'demo' && !q.has('at')) {
  const { Visitor } = await import('./visit.ts');
  visitor = new Visitor(space, $('.card'), {
    go(on) {
      away = on;
      document.documentElement.toggleAttribute('data-away', on);
      box.back();
      ask.close();
      card(null);
      place(true);
      if (on) return;
      space.onpick = card;
      space.onship = (a) => void visit(a);
      space.onstar = () => void ask.show();
      if (stats && space.lit) space.feed(stats), space.crew(crew.filter(flies));
      requestAnimationFrame(() => tabs.fit());
    },
    world: () => DO.world(),
    theme: () => { set.theme = THEMES[(THEMES.findIndex((t) => t.id === theme.id) + 1) % THEMES.length].id; keep(); look(); },
    colours: () => theme,
  });
  document.body.append(visitor.box);
}
look();
document.documentElement.dataset.mode = set.mode;
words();
place(true);
await Promise.all(["13px 'JetBrains Mono'", "13px 'B612'", "700 13px 'B612'"].map((f) => document.fonts.load(f))).catch(() => {});
space.rewrite();
void tabs.add();
visitor?.begin(q.get('github'), q.get('vs'));
requestAnimationFrame(loop);
// The star is lit while the shell is ready already: nobody has to wait for the show
setTimeout(() => {
  space.ignite();
  document.documentElement.dataset.on = '';
  panels.on = true;
  if (away) return;
  if (stats) space.feed(stats);
  if (crew.length) space.crew(crew.filter(flies));
}, 120);
if (import.meta.env.DEV) Object.assign(window, { __orbitdeck: { space, tabs, box, ask, do: DO } });
if (testing) void import('./selftest.ts').then((m) => m.run(space, tabs, () => ({ stats, crew })));
