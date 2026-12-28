// The three sources of shells and numbers.
import type { Source } from './types.ts';
import { demo } from './demo.ts';

export async function connect(): Promise<Source> {
  if ('__TAURI_INTERNALS__' in window) return app();
  const q = new URLSearchParams(location.search);
  if (import.meta.env.DEV && q.get('bridge')) return bridge(q.get('bridge')!, q.get('token') ?? '');
  return demo();
}
async function app(): Promise<Source> {
  const [{ invoke, Channel }, { listen }, { openUrl }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/event'), import('@tauri-apps/plugin-opener')]);
  const quiet = (p: Promise<unknown>) => void p.catch(() => {});
  return {
    kind: 'app',
    on(e: string, f: (v: any) => void) {
      if (e === 'host') {
        const ask = () => void invoke<any>('host').then((h) => h.cores && f(h));
        void listen('host', ask).then(ask);
      } else void listen(e, (x) => f(x.payload));
      if (e === 'stats') void invoke<any>('last_stats').then((s) => s && f(s));
    },
    open(options, data, over) {
      const output = new Channel<ArrayBuffer>(), end = new Channel<number>();
      output.onmessage = (b) => data(new Uint8Array(b));
      end.onmessage = over;
      return invoke<number>('shell_open', { options, output, over: end });
    },
    write: (id, data) => quiet(invoke('shell_write', { id, data })),
    drawn: (id, bytes) => quiet(invoke('shell_drawn', { id, bytes })),
    resize: (id, cols, rows) => quiet(invoke('shell_resize', { id, cols, rows })),
    close: (id) => quiet(invoke('shell_close', { id })),
    info: (id) => invoke('shell_info', { id }),
    pace: (ms, agents) => quiet(invoke('pace', { ms, agents })),
    history: () => invoke('history'),
    moment: (at) => invoke('moment', { at: Math.round(at) }),
    tools: () => invoke('ask_tools'),
    ask(tool, question, chinese, piece) { const output = new Channel<string>(); output.onmessage = piece; return invoke('ask', { tool, question, chinese, output }); },
    stop: () => quiet(invoke('ask_stop')),
    path: () => invoke('own_path'),
    browse: (url) => quiet(openUrl(url)),
    leave: () => quiet(invoke('leave')),
  } as Source;
}
/** Development only: the real shells and numbers in a browser, through examples/bridge.rs */
async function bridge(port: string, token: string): Promise<Source> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/?${token}`);
  ws.binaryType = 'arraybuffer';
  const on = new Map<string, ((v: any) => void)[]>(), last = new Map<string, any>();
  const wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  const shells = new Map<number, { data: (b: Uint8Array) => void; over: (c: number) => void }>();
  const pieces = new Map<number, (s: string) => void>();
  let n = 0, key = 0;
  ws.onmessage = ({ data }) => {
    if (data instanceof ArrayBuffer) return shells.get(new DataView(data).getUint32(0, true))?.data(new Uint8Array(data, 4));
    const m = JSON.parse(data);
    if (m.on === 'piece') return pieces.get(m.key)?.(m.v);
    if (m.on === 'over') return shells.get(m.key)?.over(m.v);
    if (m.on) return last.set(m.on, m.v), on.get(m.on)?.forEach((f) => f(m.v));
    const w = wait.get(m.n);
    wait.delete(m.n);
    if (m.error) w?.no(new Error(m.error));
    else w?.ok(m.v);
  };
  await new Promise<void>((ok, no) => { ws.onopen = () => ok(); ws.onerror = () => no(new Error('no bridge')); });
  const call = (what: string, a: object) => new Promise<any>((ok, no) => { wait.set(++n, { ok, no }); ws.send(JSON.stringify({ n, do: what, a })); });
  return {
    kind: 'bridge',
    on(e: string, f: (v: any) => void) { on.set(e, [...(on.get(e) ?? []), f]); if (last.has(e)) f(last.get(e)); },
    open(options, data, over) { const k = ++key; shells.set(k, { data, over }); return call('shell_open', { key: k, options }); },
    write: (id, data) => void call('shell_write', { id, data }),
    drawn: (id, bytes) => void call('shell_drawn', { id, bytes }),
    resize: (id, cols, rows) => void call('shell_resize', { id, cols, rows }),
    close: (id) => void call('shell_close', { id }),
    info: (id) => call('shell_info', { id }),
    pace: () => {},
    history: () => call('history', {}),
    moment: (at) => call('moment', { at: Math.round(at) }),
    tools: () => call('ask_tools', {}),
    ask(tool, question, chinese, piece) { const k = ++key; pieces.set(k, piece); return call('ask', { key: k, tool, question, chinese }); },
    stop: () => void call('ask_stop', {}),
    path: async () => '/Applications/Orbitdeck.app/Contents/MacOS/orbitdeck',
    browse: (url) => void window.open(url, '_blank', 'noopener'),
    leave: () => {},
  } as Source;
}
