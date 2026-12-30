import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, clean, fleet, Lost, read, short, type Account, type Repo } from '../src/github.ts';

const NOW = Date.parse('2026-12-30T12:00:00Z'), day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const repo = (name: string, stars: number, pushed = 100, more: Partial<Repo> = {}): Repo => ({ name, full_name: `ada/${name}`, description: null, stargazers_count: stars, forks_count: 0, language: 'Rust', pushed_at: day(pushed), created_at: day(900), fork: false, archived: false, html_url: `https://github.com/ada/${name}`, ...more });
const account = (repos: Repo[], events: Account['events'] = []): Account => ({ user: { login: 'ada', name: 'Ada', public_repos: repos.length, followers: 3, created_at: day(2000), type: 'User' }, repos, events });

test('names: what may stand in an address, and nothing else', () => {
  for (const [a, b] of [['ada', 'ada'], [' @ada ', 'ada'], ['https://github.com/ada-l/x?y', 'ada-l'], ['github.com/Ada', 'Ada']]) assert.equal(clean(a), b);
  for (const s of ['', '-ada', 'ada--l', 'a b', '../user', 'ada_l', 'x'.repeat(40), '<b>', 'https://evil.example/ada']) assert.equal(clean(s), null, s);
});

test('the best known and the latest projects become planets', () => {
  const l = [...Array.from({ length: 20 }, (_, i) => repo(`old${i}`, i * 10)), repo('fresh', 0, 0), repo('copy', 9000, 0, { fork: true })];
  const f = fleet(account(l), NOW), names = f.stats.apps.map((a) => a.name);
  assert.equal(names.length, 11);
  assert.ok(names.includes('old19') && names.includes('fresh') && !names.includes('copy'));
  const of = (n: string) => f.stats.apps.find((a) => a.name === n)!;
  assert.ok(of('old19').mem > of('fresh').mem && of('fresh').cpu > 20 && of('old19').cpu < 1);
  assert.equal(of('old19').system, true);
  assert.equal(of('old19').tag, '★ 190');
  assert.equal(f.stars, 1900);
});

test('accounts with nothing, without stars, and with forks only', () => {
  for (const l of [[], [repo('a', 0)], [repo('b', 5, 1, { fork: true })]]) {
    const f = fleet(account(l), NOW);
    assert.equal(f.stats.apps.length, l.length);
    assert.ok(f.stats.apps.every((a) => a.mem > 0 && a.mem <= f.stats.memTotal && Number.isFinite(a.cpu)));
    assert.ok(f.stats.cpu > 0 && f.stats.cpu < 100 && Number.isFinite(f.stats.down));
  }
});

test('the latest activity becomes ships, one for each project', () => {
  const e = (type: string, name: string, d: number) => ({ type, repo: { name }, created_at: day(d) });
  const f = fleet(account([repo('a', 1)], [e('PushEvent', 'ada/a', 0.1), e('IssuesEvent', 'ada/a', 0.2), e('PullRequestEvent', 'bob/b', 5), e('PushEvent', 'ada/c', 40), e('StrangeEvent', 'ada/d', 0)]), NOW);
  assert.deepEqual(f.crew.map((a) => [a.project, a.state, a.steps[0].tool]), [['a', 'working', 'pushed'], ['bob/b', 'present', 'pull request']]);
});

test('times and numbers are short', () => {
  assert.deepEqual([0.0001, 1 / 24, 1, 45, 100, 900].map((d) => ago(day(d), NOW)), ['just now', '1 hour ago', '1 day ago', '45 days ago', '3 months ago', '2 years ago']);
  assert.deepEqual([7, 999, 1000, 1540, 17_300, 560_844, 2_100_000].map(short), ['7', '999', '1k', '1.5k', '17k', '561k', '2.1M']);
});

test('asks GitHub only, and says what went wrong', async () => {
  const seen: string[] = [];
  const answer = (status: number, body: unknown = {}, headers = {}) => (async (u: any) => { seen.push(String(u)); return new Response(JSON.stringify(body), { status, headers }); }) as typeof fetch;
  await assert.rejects(read('ada', answer(404)), (e: any) => e instanceof Lost && /no “ada”/.test(e.message));
  await assert.rejects(read('ada', answer(403, {}, { 'x-ratelimit-reset': String(Date.now() / 1000 + 600) })), /60 questions.*10 min/);
  await assert.rejects(read('ada', answer(500)), /500/);
  await assert.rejects(read('ada', (async () => { throw new TypeError('x'); }) as typeof fetch), /cannot be reached/);
  // Very many projects: the best known are asked for too, and nothing counts twice
  const big = (async (u: any) => { u = String(u); seen.push(u); const v = u.includes('/search/') ? { items: [repo('best', 9), repo('a', 1)] } : u.includes('/events/') ? [] : u.includes('/repos') ? [repo('a', 1)] : { login: 'ada', name: null, public_repos: 900, followers: 0, created_at: day(9) }; return new Response(JSON.stringify(v)); }) as typeof fetch;
  const a = await read('ada', big);
  assert.deepEqual([a.repos.map((r) => r.name).sort(), a.more], [['a', 'best'], true]);
  assert.ok(seen.every((u) => u.startsWith('https://api.github.com/')));
});
