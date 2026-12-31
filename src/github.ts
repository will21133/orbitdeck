// A GitHub account as a star system. Asks only for what everybody can see, and only GitHub itself.
import type { Agent, App, Stats } from './types.ts';
import { L } from './i18n.ts';

export interface Repo { name: string; full_name: string; description: string | null; stargazers_count: number; forks_count: number; language: string | null; pushed_at: string; created_at: string; fork: boolean; archived: boolean; html_url: string }
export interface User { login: string; name: string | null; public_repos: number; followers: number; created_at: string; type: string }
export interface Happening { type: string; repo: { name: string }; created_at: string }
/** `more`: the account has more projects than were read */
export interface Account { user: User; repos: Repo[]; events: Happening[]; more?: boolean }
export interface Fleet { stats: Stats; crew: Agent[]; repos: Map<string, Repo>; stars: number; languages: [string, number][] }

const DAY = 86_400_000;
/** Only what a GitHub name can be: nothing else goes into an address */
export function clean(s: string): string | null {
  const m = s.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?@?([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38})(?:[/?#].*)?$/i);
  return m ? m[1] : null;
}
export function ago(at: string, now = Date.now()): string {
  const m = Math.max(0, (now - Date.parse(at)) / 60_000), h = m / 60, d = h / 24;
  const n = (x: number, en: string, zh: string) => L(`${Math.floor(x)} ${en}${Math.floor(x) === 1 ? '' : 's'} ago`, `${Math.floor(x)} ${zh}前`);
  return m < 1 ? L('just now', '刚刚') : h < 1 ? n(m, 'minute', '分钟') : d < 1 ? n(h, 'hour', '小时') : d < 60 ? n(d, 'day', '天') : d < 730 ? n(d / 30.4, 'month', '个月') : n(d / 365.25, 'year', '年');
}
/** For a picture that is made once a day: nothing in it is wrong by tomorrow */
export const lately = (at: string, now = Date.now()) => (now - Date.parse(at) < 1.5 * 86_400_000 ? L('lately', '最近') : ago(at, now));
export const short = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '')}k` : `${(n / 1e6).toFixed(1)}M`);

/** Planets: size is the stars, glow is how lately something was pushed, moons are forks. Ships: what happened last. `summit`: the stars of the largest planet, when it stands in another system */
export function fleet({ user, repos, events }: Account, now = Date.now(), when = ago, summit = 1): Fleet {
  const own = repos.filter((r) => !r.fork), all = own.length ? own : repos;
  const top = Math.max(summit, ...all.map((r) => r.stargazers_count)), stars = all.reduce((n, r) => n + r.stargazers_count, 0);
  const heat = (r: Repo) => 30 * Math.exp(-Math.max(0, now - Date.parse(r.pushed_at)) / DAY / 9);
  const TOTAL = 1e9;
  // Room for eleven: the best known, and what is worked on just now
  const known = [...all].sort((a, b) => b.stargazers_count - a.stargazers_count || Date.parse(b.pushed_at) - Date.parse(a.pushed_at));
  const now4 = [...all].sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at)).filter((r) => !known.slice(0, 7).includes(r)).slice(0, 4);
  const apps: App[] = [...known.slice(0, 7), ...now4].map((r) => ({
    id: r.full_name, name: r.name, cpu: heat(r), procs: 1 + r.forks_count, age: Math.max(0, now - Date.parse(r.created_at)) / 1000, system: false,
    mem: TOTAL * (0.012 + 0.27 * (Math.log1p(r.stargazers_count) / Math.log1p(top)) ** 2.2),
    tag: r.stargazers_count ? `★ ${short(r.stargazers_count)}` : '',
  }));
  // The one with the most stars wears the ring
  const first = apps.length ? apps.reduce((a, b) => (b.mem > a.mem ? b : a)) : null;
  if (first && stars) first.system = true;
  const busy = all.filter((r) => now - Date.parse(r.pushed_at) < 14 * DAY).length;
  const lang = new Map<string, number>();
  for (const r of all) if (r.language) lang.set(r.language, (lang.get(r.language) ?? 0) + 1);
  const crew: Agent[] = [];
  for (const e of events) {
    const at = Date.parse(e.created_at), what = SAY[e.type];
    if (!what || now - at > 30 * DAY || crew.length >= 5 || crew.some((a) => a.dir === e.repo.name)) continue;
    const mine = e.repo.name.toLowerCase().startsWith(`${user.login.toLowerCase()}/`);
    crew.push({ id: e.repo.name, kind: 'github', project: mine ? e.repo.name.split('/')[1] : e.repo.name, dir: e.repo.name, model: '', state: now - at < 3 * DAY ? 'working' : 'present', parent: null, steps: [{ tool: L(...what), target: when(e.created_at, now), at }], count: 1, tokens: 0, last: at });
  }
  const shown = apps.reduce((n, a) => n + a.procs, 0);
  const stats: Stats = { cpu: Math.min(95, 14 + 60 * (1 - Math.exp(-busy / 4))), cores: [], memUsed: 0, memTotal: TOTAL, swapUsed: 0, swapTotal: 0, down: stars ? 500 * (1 + stars) ** 0.45 : 0, up: 0, read: 0, write: 0, disks: [], battery: null, temp: null, uptime: 0, procs: shown + Math.min(240, 30 + Math.round(Math.sqrt(user.followers) * 6)), apps };
  return { stats, crew, repos: new Map(all.map((r) => [r.full_name, r])), stars, languages: [...lang].sort((a, b) => b[1] - a[1]) };
}
const SAY: Record<string, [string, string]> = { PushEvent: ['pushed', '推送'], PullRequestEvent: ['pull request', '合并请求'], IssuesEvent: ['issue', '议题'], IssueCommentEvent: ['commented', '评论'], ReleaseEvent: ['release', '发布'], CreateEvent: ['created', '新建'], PullRequestReviewEvent: ['reviewed', '审阅'], ForkEvent: ['forked', '复刻'], WatchEvent: ['starred', '点星'] };

export class Lost extends Error {}
/** Reads the public account. Ten minutes long the answer is kept, because GitHub allows 60 questions an hour. */
export async function read(name: string, ask: typeof fetch = fetch): Promise<Account> {
  const key = `orbitdeck.github.${name.toLowerCase()}`;
  try {
    const x = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (x && Date.now() - x.at < 600_000) return x.v;
  } catch { /* ask again */ }
  const get = async (path: string) => {
    let r: Response;
    try { r = await ask(path.startsWith('https:') ? path : `https://api.github.com/users/${name}${path}`, { headers: { accept: 'application/vnd.github+json' }, referrerPolicy: 'no-referrer', credentials: 'omit' }); } catch { throw new Lost(L('GitHub cannot be reached. Is the internet there?', '连不上 GitHub，请检查网络。')); }
    if (r.status === 404) throw new Lost(L(`There is no “${name}” on GitHub.`, `GitHub 上没有“${name}”。`));
    if (r.status === 403 || r.status === 429) {
      const m = Math.max(1, Math.ceil((Number(r.headers.get('x-ratelimit-reset')) * 1000 - Date.now()) / 60_000));
      throw new Lost(L(`GitHub allows 60 questions an hour from one place, and they are used up.${m < 61 ? ` Try again in ${m} min.` : ''}`, `GitHub 限制每小时查询 60 次，现在用完了。${m < 61 ? `请 ${m} 分钟后再试。` : '请稍后再试。'}`));
    }
    if (!r.ok) throw new Lost(L(`GitHub answers with an error (${r.status}).`, `GitHub 返回了错误（${r.status}）。`));
    return r.json();
  };
  const user: User = await get('');
  const pages = Math.min(3, Math.max(1, Math.ceil(user.public_repos / 100)));
  // Of very many projects the best known are asked for as well
  const known = user.public_repos > pages * 100 ? get(`https://api.github.com/search/repositories?q=user:${name}+fork:false&sort=stars&per_page=100`).then((x) => x.items ?? [], () => []) : [];
  const [events, best, ...repos] = await Promise.all([get('/events/public?per_page=60').catch(() => []), known, ...Array.from({ length: pages }, (_, i) => get(`/repos?per_page=100&sort=pushed&page=${i + 1}`))]);
  const slim = (o: any, k: string[]) => Object.fromEntries(k.map((x) => [x, o[x]]));
  const v = {
    user: slim(user, ['login', 'name', 'public_repos', 'followers', 'created_at', 'type']),
    more: user.public_repos > pages * 100,
    repos: [...new Map([...repos.flat(), ...best].map((r: any) => [r.full_name, r])).values()].map((r: any) => slim(r, ['name', 'full_name', 'description', 'stargazers_count', 'forks_count', 'language', 'pushed_at', 'created_at', 'fork', 'archived', 'html_url'])),
    events: events.map((e: any) => ({ type: e.type, repo: { name: e.repo.name }, created_at: e.created_at })),
  } as unknown as Account;
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch { /* not kept */ }
  return v;
}
