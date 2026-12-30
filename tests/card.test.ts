import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRANCH, create, line, workflow } from '../src/card.ts';
import { animate, parts } from '../src/webp.ts';
import { fleet, type Account } from '../src/github.ts';

const ada = { user: 'ada', world: 'city', theme: 'glacier', lang: 'en' }, ROOT = join(import.meta.dirname, '..');

test('what one puts on a profile fits the action', () => {
  const w = workflow(ada), a = readFileSync(join(ROOT, 'card/action.yml'), 'utf8');
  for (const k of [...w.matchAll(/^ {10}(\w+): /gm)].map((m) => m[1])) assert.match(a, new RegExp(`^  ${k}:$`, 'm'));
  assert.ok(a.includes(`default: ${BRANCH}\n`));
  for (const u of ['ada', 'x', 'Some-Long-Name-39']) { const [m, h] = workflow({ ...ada, user: u }).match(/cron: '(\d+) (\d+) \* \* \*'/)!.slice(1).map(Number); assert.ok(m < 60 && h < 24); }
  assert.equal(line(ada), '[![My projects as a star system](https://raw.githubusercontent.com/ada/ada/orbitdeck-card/orbitdeck.webp)](https://will21133.github.io/orbitdeck/play/?github=ada&world=city&theme=glacier)');
  const u = new URL(create(ada, 'main'));
  assert.deepEqual([u.origin + u.pathname, u.searchParams.get('filename'), u.searchParams.get('value')], ['https://github.com/ada/ada/new/main', '.github/workflows/orbitdeck.yml', w]);
});

test('single pictures become one that moves', () => {
  const chunk = (id: string, d: number[]) => [...Buffer.from(id), d.length, 0, 0, 0, ...d, ...(d.length % 2 ? [0] : [])];
  const pic = (d: number[]) => { const b = [...Buffer.from('WEBP'), ...chunk('VP8X', Array(10).fill(0)), ...chunk('ALPH', [1, 2, 3]), ...chunk('VP8 ', d)]; return Uint8Array.from([...Buffer.from('RIFF'), b.length, 0, 0, 0, ...b]); };
  const m = animate([pic([9, 9]), pic([8, 8, 8])], 880, 440, 100), p = parts(m);
  assert.equal(new DataView(m.buffer).getUint32(4, true), m.length - 8);
  assert.deepEqual(p.map((x) => x.id), ['VP8X', 'ANIM', 'ANMF', 'ANMF']);
  assert.equal(p[0].data[0], 2 | 16);
  const f = p[2].data;
  assert.deepEqual([f[6] | (f[7] << 8), f[9] | (f[10] << 8), f[12]], [879, 439, 100]);
  assert.throws(() => parts(Uint8Array.from(Buffer.from('this is no picture at all'))));
});

test('the program that GitHub runs is made from this source', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'card-'));
  try {
    for (const mode of ['page', 'main']) execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '-c', 'card/vite.config.ts', '--mode', mode, '--outDir', dir], { cwd: ROOT, stdio: 'ignore' });
    for (const f of ['page.js', 'main.mjs']) assert.ok(readFileSync(join(dir, f)).equals(readFileSync(join(ROOT, 'card/dist', f))), `card/dist/${f} is old: npm run card`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pictures get a branch of their own, and nothing else is ever touched', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'keep-')), remote = join(dir, 'remote.git'), work = join(dir, 'work'), out = join(dir, 'out');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const keep = (branch: string, main = 'trunk') => spawnSync('bash', [join(ROOT, 'card/keep.sh')], { encoding: 'utf8', env: { ...process.env, CARD_OUT: out, CARD_BRANCH: branch, CARD_MAIN: main, CARD_REMOTE: remote, CARD_TOKEN: '' } });
  try {
    mkdirSync(work); mkdirSync(out);
    git(dir, 'init', '-q', '--bare', remote);
    git(work, 'init', '-q', '-b', 'trunk');
    writeFileSync(join(work, 'README.md'), 'mine');
    git(work, 'add', '.'); git(work, 'commit', '-qm', 'mine');
    git(work, 'push', '-q', remote, 'trunk', 'trunk:notes');
    const before = git(remote, 'rev-parse', 'trunk');
    assert.match(keep(BRANCH).stdout, /no picture/);
    writeFileSync(join(out, 'orbitdeck.webp'), 'one'); writeFileSync(join(out, 'orbitdeck.png'), 'one');
    for (const b of ['trunk', 'main', 'master', '', '--force', 'a b', '../x', 'a:b']) assert.equal(keep(b).status, 1, b);
    assert.match(keep('notes').stdout, /holds other files/);
    assert.equal(git(remote, 'show', 'notes:README.md'), 'mine');
    assert.equal(keep(BRANCH).status, 0);
    writeFileSync(join(out, 'orbitdeck.webp'), 'two');
    assert.equal(keep(BRANCH).status, 0);
    assert.equal(git(remote, 'show', `${BRANCH}:orbitdeck.webp`), 'two');
    assert.equal(git(remote, 'rev-list', '--count', BRANCH), '1');
    assert.equal(git(remote, 'rev-parse', 'trunk'), before);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the card says nothing that is wrong by tomorrow', async () => {
  const { lately } = await import('../src/github.ts');
  const now = Date.parse('2026-12-30T12:00:00Z'), at = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const a: Account = { user: { login: 'ada', name: null, public_repos: 0, followers: 0, created_at: at(9999), type: 'User' }, repos: [], events: [{ type: 'PushEvent', repo: { name: 'ada/a' }, created_at: at(1) }, { type: 'PushEvent', repo: { name: 'ada/b' }, created_at: at(80) }] };
  assert.deepEqual(fleet(a, now, lately).crew.map((c) => c.steps[0].target), ['lately', '3 days ago']);
});
