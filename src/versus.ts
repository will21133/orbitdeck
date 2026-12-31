// Two GitHub accounts beside each other: what is counted, and the picture of both.
import type { Theme } from './themes.ts';
import { short, type Account, type Fleet, type Repo } from './github.ts';
import { FONT } from './poster.ts';
import { L } from './i18n.ts';

const DAY = 86_400_000;
export interface Row { what: string; a: string; b: string; /** Which one is larger; 0 when equal, or when size says nothing */ more: -1 | 0 | 1 }
const own = ({ repos }: Account) => { const l = repos.filter((r) => !r.fork); return l.length ? l : repos; };
/** Both systems use one scale: the best known project of the two is the largest planet */
export const summit = (...l: Account[]) => Math.max(1, ...l.flatMap(own).map((r: Repo) => r.stargazers_count));

export function rows(a: Account, x: Fleet, b: Account, y: Fleet, now = Date.now()): Row[] {
  const years = (q: Account) => Math.max(0, Math.floor((now - Date.parse(q.user.created_at)) / 31_557_600_000));
  const active = (q: Account) => own(q).filter((r) => now - Date.parse(r.pushed_at) < 30 * DAY).length;
  const row = (what: string, u: number, v: number, plus: [boolean, boolean] = [false, false], show: (n: number) => string = short): Row => ({ what, a: show(u) + (plus[0] ? '+' : ''), b: show(v) + (plus[1] ? '+' : ''), more: u === v ? 0 : u > v ? -1 : 1 });
  const part: [boolean, boolean] = [!!a.more, !!b.more], count = (q: Account, f: Fleet) => (q.more ? q.user.public_repos : f.repos.size);
  return [
    row(L('stars', '星'), x.stars, y.stars, part),
    row(L('projects', '项目'), count(a, x), count(b, y)),
    row(L('worked on in 30 days', '30 天内更新过'), active(a), active(b), part),
    row(L('followers', '关注者'), a.user.followers, b.user.followers),
    row(L('languages', '语言'), x.languages.length, y.languages.length, part),
    // Older is not better, so nobody is marked
    { ...row(L('years on GitHub', '加入年数'), years(a), years(b)), more: 0 },
  ];
}

/** One picture from two, each half as wide, with names and numbers */
export function duel(left: HTMLCanvasElement, right: HTMLCanvasElement, W: number, H: number, T: Theme, names: [Account, Account], table: Row[]): HTMLCanvasElement {
  const c = document.createElement('canvas'), k = (left.width * 2) / W, g = c.getContext('2d')!;
  c.width = Math.round(W * k);
  c.height = Math.round(H * k);
  g.scale(k, k);
  g.drawImage(left, 0, 0, W / 2, H);
  g.drawImage(right, W / 2, 0, W / 2, H);
  const shade = g.createLinearGradient(0, H, 0, H - 250);
  shade.addColorStop(0, T.bg);
  shade.addColorStop(0.62, `${T.bg}e0`);
  shade.addColorStop(1, `${T.bg}00`);
  g.fillStyle = shade;
  g.fillRect(0, H - 250, W, 250);
  g.fillStyle = `${T.line}55`;
  g.fillRect(W / 2 - 0.5, 0, 1, H - 190);
  g.textBaseline = 'alphabetic';
  const write = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign, bold = false, room = 1e4) => {
    g.textAlign = align;
    g.fillStyle = color;
    do g.font = `${bold ? 700 : 400} ${size}px ${FONT}`; while (g.measureText(s).width > room && --size > 11);
    g.fillText(s, x, y);
  };
  names.forEach(({ user }, i) => {
    const x = i ? W - 44 : 44, side = i ? 'right' : 'left';
    write(user.name || user.login, x, H - 74, 38, T.ink, side, true, 380);
    write(`github.com/${user.login}`, x, H - 44, 17, T.dim, side, false, 380);
  });
  table.slice(0, 5).forEach((r, i) => {
    const y = H - 156 + i * 25;
    write(r.what, W / 2, y, 15, T.dim, 'center');
    write(r.a, W / 2 - 96, y, 18, r.more === -1 ? T.hot : T.ink, 'right', r.more === -1);
    write(r.b, W / 2 + 96, y, 18, r.more === 1 ? T.hot : T.ink, 'left', r.more === 1);
  });
  write('Orbitdeck', W / 2, H - 18, 15, T.hot, 'center', true);
  return c;
}
