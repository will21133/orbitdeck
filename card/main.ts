// Makes the card: asks GitHub, lets a browser without a window draw, and writes the pictures.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clean, read } from '../src/github.ts';

const WORLDS = ['stars', 'abyss', 'city'], THEMES = ['perihelion', 'glacier', 'phosphor', 'redshift'];
const env = (k: string, d: string) => process.env[`CARD_${k}`]?.trim() || d;
const pick = (k: string, l: string[]) => { const v = env(k, l[0]).toLowerCase(); if (!l.includes(v)) throw new Error(`${k.toLowerCase()} is “${v}”. Possible: ${l.join(', ')}`); return v; };

function chrome(): string {
  const l = [process.env.CHROME_PATH, ...(process.platform === 'darwin' ? ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`) : process.platform === 'win32' ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'] : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'])];
  const f = l.find((p) => p && existsSync(p));
  if (!f) throw new Error('No Chrome was found. Set CHROME_PATH.');
  return f;
}
/** Whether a program has ended, after waiting for it at most so long */
const ended = (p: ChildProcess, ms: number) => new Promise<boolean>((ok) => {
  const over = () => p.exitCode !== null || p.signalCode !== null;
  if (over() || !ms) return ok(over());
  const t = setTimeout(() => ok(over()), ms);
  p.once('exit', () => { clearTimeout(t); ok(true); });
});
/** Runs the script in an empty page and gives back what it answers */
async function draw(script: string, call: string): Promise<any> {
  const dir = mkdtempSync(join(tmpdir(), 'orbitdeck-card-'));
  // The page is empty and the script is our own; without rights to make a sandbox, as on GitHub's machines, Chrome would not start
  const p = spawn(chrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  p.stderr.on('data', (d) => { said = (said + d).slice(-3000); });
  const limit = setTimeout(() => p.kill('SIGKILL'), 240_000);
  try {
    const f = join(dir, 'DevToolsActivePort');
    for (let i = 0; !existsSync(f) || !readFileSync(f, 'utf8').includes('\n'); i++) { if (i > 300 || p.exitCode !== null) throw new Error(`Chrome did not start. ${said}`); await new Promise((r) => setTimeout(r, 100)); }
    const port = readFileSync(f, 'utf8').split('\n')[0];
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x: any) => x.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map<number, (v: any) => void>();
    let n = 0, gone: (e: Error) => void = () => {};
    const end = new Promise<never>((_, no) => { gone = no; });
    ws.onmessage = (m) => { const x = JSON.parse(String(m.data)); wait.get(x.id)?.(x); };
    ws.onclose = () => gone(new Error(`Chrome stopped. ${said}`));
    await new Promise<void>((ok, no) => { ws.onopen = () => ok(); ws.onerror = () => no(new Error('Chrome does not answer.')); });
    const run = async (expression: string) => {
      const x: any = await Promise.race([end, new Promise((ok) => { wait.set(++n, ok); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); })]);
      const e = x.error ?? x.result?.exceptionDetails;
      if (e) throw new Error(e.exception?.description ?? e.message ?? e.text);
      return x.result.result.value;
    };
    await run(script);
    const v = await run(call);
    end.catch(() => {});
    // Asked to go, it ends its helpers as well
    ws.send(JSON.stringify({ id: ++n, method: 'Browser.close' }));
    await ended(p, 5000);
    return v;
  } finally {
    clearTimeout(limit);
    if (!(await ended(p, 0))) p.kill('SIGKILL'), await ended(p, 3000);
    // A helper may still write there. The picture is what counts, not a folder that the system removes anyway.
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* left to the system */ }
  }
}
try {
  const user = clean(env('USER', ''));
  if (!user) throw new Error('user must be a GitHub name.');
  const wish = { world: pick('WORLD', WORLDS), theme: pick('THEME', THEMES), lang: pick('LANG', ['en', 'zh']), seconds: 6, fps: 10, quality: 0.6 };
  const token = process.env.CARD_TOKEN;
  // The token only raises the number of questions one may ask; it goes to GitHub and nowhere else
  const ask: typeof fetch = (u, o) => fetch(u, { ...o, headers: { ...(o?.headers as Record<string, string>), 'user-agent': 'orbitdeck-card', ...(token && String(u).startsWith('https://api.github.com/') ? { authorization: `Bearer ${token}` } : {}) } });
  const account = await read(user, ask);
  // GitHub's machines have no Chinese, Japanese or Korean letters: fetched only for those who need them
  if (process.platform === 'linux' && process.env.GITHUB_ACTIONS && (wish.lang === 'zh' || /[\u3040-\u9fff\uac00-\ud7af]/.test(JSON.stringify([account.user.name, account.repos.map((x) => x.name)]))))
    try { execFileSync('sudo', ['sh', '-c', 'apt-get update -qq && apt-get install -y -qq --no-install-recommends fonts-noto-cjk'], { stdio: 'ignore', timeout: 180_000 }); } catch { console.log('::warning::The font for Chinese letters could not be installed.'); }
  const t = Date.now(), r = await draw(readFileSync(join(import.meta.dirname, 'page.js'), 'utf8'), `make(${JSON.stringify(account)}, ${JSON.stringify(wish)})`);
  const out = env('OUT', 'orbitdeck-card');
  mkdirSync(out, { recursive: true });
  const moving = Buffer.from(r.moving, 'base64'), still = Buffer.from(r.still, 'base64');
  writeFileSync(join(out, 'orbitdeck.webp'), moving);
  writeFileSync(join(out, 'orbitdeck.png'), still);
  console.log(`${account.user.login}: ${r.planets} planets, ${r.ships} ships, ${r.frames} pictures in ${Math.round((Date.now() - t) / 1000)} s. ${out}/orbitdeck.webp ${Math.round(moving.length / 1024)} KB, orbitdeck.png ${Math.round(still.length / 1024)} KB`);
} catch (e) {
  console.error(`::error::${String((e as Error).message ?? e).replace(/\s+/g, ' ').slice(0, 900)}`);
  process.exitCode = 1;
}
