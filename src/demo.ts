// An invented computer, for the page on the web and for pictures: nobody has to show their own.
import type { Agent, App, Event, Source, Stats, Step } from './types.ts';
import { L } from './i18n.ts';

const G = 1024 ** 3;
const APPS: [string, number, number, number, boolean?][] = [['Firefox', 3.4, 9, 14], ['Blender', 2.6, 24, 1], ['Godot', 1.5, 7, 2], ['Code', 1.9, 5, 18], ['node', 0.9, 11, 6], ['Music', 0.42, 1.2, 2], ['postgres', 0.36, 0.8, 9], ['Slack', 1.1, 1.6, 7], ['ollama', 5.2, 3, 2], ['Mail', 0.3, 0.2, 1], ['macOS', 4.1, 6, 310, true], ['git', 0.05, 0.4, 1], ['ffmpeg', 0.24, 0, 1]];
const WORK: [string, string, string[][]][] = [
  ['pong-remake', 'claude-opus-5-6', [['Read', 'ball.ts'], ['Edit', 'ball.ts'], ['Bash', 'npm'], ['Grep', ''], ['Edit', 'paddle.ts'], ['Bash', 'node'], ['Read', 'score.ts'], ['Write', 'score.test.ts'], ['Bash', 'npm']]],
  ['weather-station', 'gpt-codex', [['shell', 'cargo'], ['apply_patch', ''], ['shell', 'cargo'], ['shell', 'git'], ['apply_patch', ''], ['shell', 'rg']]],
];
const wave = (t: number, p: number, s: number) => (Math.sin(t / p + s) + Math.sin(t / (p * 0.37) + s * 2.1) * 0.5) / 1.5;

export function demo(): Source {
  const on = new Map<string, ((v: any) => void)[]>();
  const say = (e: string, v: unknown) => on.get(e)?.forEach((f) => f(v));
  const t0 = Date.now();
  const still = new URLSearchParams(location.search).get('at');
  const clock = () => (still ? Number(still) : 0) + (Date.now() - t0) / 1000;
  let push = 0;
  const stats = (t = clock()): Stats => {
    if (Math.abs(t - clock()) < 1) push *= 0.86;
    const apps: App[] = APPS.map(([name, mem, cpu, procs, system], i) => ({ id: name, name, procs, system: !!system, age: 4000 + i * 977 + t, mem: mem * G * (1 + 0.06 * wave(t, 40, i)), cpu: Math.max(0, cpu * (0.55 + 0.75 * wave(t, 9 + i, i * 3)) + (name === 'node' ? push * 0.5 : 0)) }));
    // Twelve minutes ago a video was made, and nobody noticed
    const film = clock() - t > 640 && clock() - t < 860;
    apps[12].cpu = film ? 52 : wave(t, 21, 2) > 0.2 ? 9 : 0;
    if (film) apps[12].mem = 2.9 * G;
    const cpu = Math.min(97, 9 + apps.reduce((n, a) => n + a.cpu, 0) * 0.62 + push * 0.4);
    return { cpu, cores: Array.from({ length: 10 }, (_, i) => Math.min(100, Math.max(2, cpu * (1.3 - i * 0.07) + 26 * wave(t, 3 + i * 0.6, i * 1.7)))), memUsed: 21.4 * G + G * wave(t, 60, 1), memTotal: 32 * G, swapUsed: 1.2 * G, swapTotal: 4 * G, down: Math.max(0, 3.1e6 * wave(t, 7, 0.4) ** 3 + 2.4e5), up: Math.max(0, 6e5 * wave(t, 5, 2) ** 3 + 3e4), read: 2e6, write: 5e6, disks: [{ name: 'System', used: 611 * G, total: 994 * G }, { name: 'Archive', used: 1.42 * 1024 * G, total: 2 * 1024 * G }], battery: { charge: 84, charging: false }, temp: 52 + cpu * 0.24, uptime: 302_400 + t, procs: 612, apps };
  };
  const agents = (): Agent[] => {
    const t = clock(), now = Date.now();
    const of = (i: number): Agent => {
      const [project, model, l] = WORK[i];
      const n = Math.floor(t / (2.6 + i * 1.3)) + 8;
      const steps: Step[] = Array.from({ length: 7 }, (_, k) => { const q = n - 6 + k; const [tool, target] = l[q % l.length]; return { tool, target, at: now - (6 - k) * 2600 }; });
      // From time to time one of them has a question
      const waiting = i === 1 && t % 46 > 30;
      return { id: `demo${i}`, kind: i ? 'codex' : 'claude', project, dir: `/Users/ada/code/${project}`, model, state: waiting ? 'waiting' : 'working', parent: null, steps, count: n, tokens: 41_000 * (i + 1) + n * 310, last: now };
    };
    const main = of(0);
    const subs: Agent[] = t % 60 < 42 ? [0, 1, 2].map((k) => ({ ...main, id: `sub${k}`, parent: 'demo0', model: 'claude-haiku-5-5', steps: [{ tool: ['Grep', 'Read', 'Bash'][k], target: '', at: now }], count: Math.floor(t / (3 + k)), tokens: 1800 + k * 90 })) : [];
    const third: Agent = { ...main, id: 'demo2', kind: 'gemini', project: 'star-atlas', dir: '/Users/ada/code/star-atlas', model: 'gemini-pro', steps: [{ tool: 'read_file', target: 'chart.svg', at: now - 4000 }, { tool: 'replace', target: 'chart.svg', at: now }], count: Math.floor(t / 7), tokens: 18_300, last: now - 3000 };
    return [main, of(1), third, ...subs];
  };
  setInterval(() => say('stats', stats()), 1000);
  setInterval(() => say('agents', agents()), 1000);
  // Somebody who tests their work says so on the screen
  setTimeout(() => say('hail', { do: 'tell', from: 'star-atlas', text: L('The star chart is ready. 214 stars, two of them had the wrong colour.', '星图画好了，一共 214 颗星，其中两颗颜色标错，已经改正。'), urgent: false }), 26_000);
  let ids = 0;
  const shells = new Map<number, (s: string) => void>();
  const enc = new TextEncoder();
  return {
    kind: 'demo',
    on(e: string, f: (v: any) => void) {
      on.set(e, [...(on.get(e) ?? []), f]);
      if (e === 'host') f({ name: 'aurora', user: 'ada', os: 'macOS 27', cpu: 'Demo silicon', cores: 10 });
      if (e === 'stats') f(stats());
      if (e === 'agents') f(agents());
    },
    async open(_o, data) {
      const id = ++ids;
      const out = (s: string) => data(enc.encode(s.replace(/\n/g, '\r\n')));
      shells.set(id, toy(out, (n) => (push = Math.min(90, push + n))));
      return id;
    },
    write: (id, d) => shells.get(id)?.(d),
    drawn() {}, resize() {},
    close: (id) => void shells.delete(id),
    info: async () => ({ name: 'zsh', cwd: '/Users/ada/code/pong-remake', at: '/Users/ada/code/pong-remake', busy: false }),
    pace() {},
    async history() {
      const now = Date.now(), t = clock();
      const strip = Array.from({ length: 360 }, (_, i) => { const s = stats(t - (359 - i) * 5); return [now - (359 - i) * 5000, s.cpu, (s.memUsed / s.memTotal) * 100 + (s.apps[12].cpu > 40 ? 8 : 0)] as [number, number, number]; });
      const events: Event[] = [{ at: now - 1_500_000, kind: 'started', app: 'Blender', amount: 1.1 * G }, { at: now - 858_000, kind: 'busy', app: 'ffmpeg', amount: 52 }, { at: now - 850_000, kind: 'grew', app: 'ffmpeg', amount: 2.7 * G }, { at: now - 380_000, kind: 'grew', app: 'ollama', amount: 3.8 * G }];
      return { strip, events };
    },
    moment: async (at) => ({ at, stats: stats(clock() - (Date.now() - at) / 1000) }),
    tools: async () => [{ id: 'demo', name: L('Example answer', '示例回答') }],
    async ask(_tool, _q, _zh, piece) {
      const a = L('Nothing is wrong right now. [[ollama]] holds the most memory, 5.2 GB, because it keeps its model ready. About a quarter of an hour ago [[ffmpeg]] used half of the processor for four minutes: that is when the fan came on.', '现在没有问题。占内存最多的是 [[ollama]]，有 5.2 GB，因为它一直把模型放在内存里。大约一刻钟前，[[ffmpeg]] 用掉了一半处理器，持续了四分钟，风扇就是那时候响起来的。');
      await new Promise((r) => setTimeout(r, 700));
      for (let i = 0; i < a.length; i += 3) piece(a.slice(i, i + 3)), await new Promise((r) => setTimeout(r, 22));
    },
    stop() {},
    path: async () => '/Applications/Orbitdeck.app/Contents/MacOS/orbitdeck',
    browse: (url) => void window.open(url, '_blank', 'noopener'),
    leave() {},
  } as Source;
}

const C = (n: number | string, s: string) => `\x1b[${n}m${s}\x1b[0m`;
const PROMPT = `${C(36, '~/code/pong-remake')} ${C(35, 'main')} ${C(33, '❯')} `;
const TEST = [`${C(1, 'RUN')}  v4.1.0 ${C(90, '~/code/pong-remake')}`, '', ` ${C(32, '✓')} ball.test.ts ${C(90, '(14 tests)')} ${C(33, '31ms')}`, ` ${C(32, '✓')} paddle.test.ts ${C(90, '(9 tests)')} ${C(33, '12ms')}`, ` ${C(31, '✗')} score.test.ts ${C(90, '(6 tests)')} ${C(33, '18ms')}`, `   ${C(31, 'AssertionError')}: expected ${C(32, '11')} to be ${C(31, '10')}`, `   ${C(90, 'at score.test.ts:27:18')}`, '', ` Tests  ${C(31, '1 failed')} ${C(90, '|')} ${C(32, '28 passed')} ${C(90, '(29)')}`, ''];
function toy(out: (s: string) => void, push: (n: number) => void) {
  let line = '';
  const say = (l: string[], done: () => void, gap = 70) => { let i = 0; const f = () => { if (i < l.length) out(`${l[i++]}\n`), setTimeout(f, gap); else done(); }; f(); };
  const ready = () => out(PROMPT);
  setTimeout(() => { out(PROMPT); [...'npm test'].forEach((c, i) => setTimeout(() => out(c), 300 + i * 55)); setTimeout(() => { out('\n'); push(40); say(TEST, ready); }, 900); }, 500);
  const run = (c: string) => {
    if (!c) return ready();
    if (c === 'help') return say([`This is an invented computer. In the app this is your real shell.`, `Try ${C(33, 'load')}, ${C(33, 'npm test')}, ${C(33, 'ls')} or ${C(33, 'clear')}.`], ready, 10);
    if (c === 'load') { push(90); return say([C(31, 'The star flares up.')], ready); }
    if (c === 'npm test') { push(40); return say(TEST, ready); }
    if (c === 'ls') return say([`${C(34, 'src')}  ${C(34, 'assets')}  README.md  package.json  ${C(32, 'run.sh')}`], ready);
    if (c === 'clear') { out('\x1b[2J\x1b[H'); return ready(); }
    say([`${c.split(' ')[0]}: not on this invented computer, try ${C(33, 'help')}`], ready, 10);
  };
  return (d: string) => {
    for (const c of d) {
      if (c === '\r') out('\n'), run(line.trim()), (line = '');
      else if (c === '\x7f') { if (line) line = line.slice(0, -1), out('\b \b'); }
      else if (c === '\x03') out('^C\n'), (line = ''), ready();
      else if (c >= ' ') line += c, out(c);
    }
  };
}
