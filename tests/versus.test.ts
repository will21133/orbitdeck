import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, fleet, type Account, type Repo } from '../src/github.ts';
import { rows, summit } from '../src/versus.ts';

const NOW = Date.parse('2026-12-31T12:00:00Z'), day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const repo = (who: string, name: string, stars: number, pushed = 100, more: Partial<Repo> = {}): Repo => ({ name, full_name: `${who}/${name}`, description: null, stargazers_count: stars, forks_count: 0, language: 'Rust', pushed_at: day(pushed), created_at: day(900), fork: false, archived: false, html_url: `https://github.com/${who}/${name}`, ...more });
const account = (login: string, repos: Repo[], more: Partial<Account['user']> = {}): Account => ({ user: { login, name: null, public_repos: repos.length, followers: 3, created_at: day(2000), type: 'User', ...more }, repos, events: [] });
const ada = account('ada', [repo('ada', 'big', 5000, 2), repo('ada', 'small', 10), repo('ada', 'copy', 90_000, 1, { fork: true })]);
const bob = account('bob', [repo('bob', 'best', 10, 3), repo('bob', 'other', 0, 5, { language: 'Go' })], { followers: 9, created_at: day(400) });

test('two systems have one scale: equal stars make equal planets', () => {
  const top = summit(ada, bob);
  assert.equal(top, 5000); // a fork does not count
  const [x, y] = [ada, bob].map((a) => fleet(a, NOW, ago, top)), size = (f: typeof x, n: string) => f.stats.apps.find((a) => a.name === n)!.mem;
  assert.equal(size(x, 'small'), size(y, 'best'));
  assert.ok(size(x, 'big') > 3 * size(y, 'best'));
  // Alone, the best known project of every account is the largest planet, as before
  assert.equal(size(fleet(ada, NOW), 'big'), size(fleet(bob, NOW), 'best'));
  assert.equal(summit(account('x', [])), 1);
});

test('what is counted, and who has more', () => {
  const l = rows(ada, fleet(ada, NOW), bob, fleet(bob, NOW), NOW), of = (s: string) => l.find((r) => r.what === s)!;
  assert.deepEqual(of('stars'), { what: 'stars', a: '5k', b: '10', more: -1 });
  assert.deepEqual([of('projects').a, of('projects').b, of('projects').more], ['2', '2', 0]);
  assert.deepEqual([of('worked on in 30 days').a, of('worked on in 30 days').b, of('worked on in 30 days').more], ['1', '2', 1]);
  assert.equal(of('followers').more, 1); assert.equal(of('languages').b, '2');
  assert.deepEqual([of('years on GitHub').a, of('years on GitHub').b, of('years on GitHub').more], ['5', '1', 0]);
});

test('of an account that was read in part only, the numbers say so', () => {
  const many = { ...ada, more: true, user: { ...ada.user, public_repos: 900 } }, l = rows(many, fleet(many, NOW), bob, fleet(bob, NOW), NOW);
  assert.deepEqual([l[0].a, l[1].a, l[1].b], ['5k+', '900', '2']);
});
