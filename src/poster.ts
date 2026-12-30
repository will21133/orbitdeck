// Whose stars these are, written onto a picture that is kept or shown elsewhere.
import type { Theme } from './themes.ts';
import { short, type Account, type Fleet } from './github.ts';
import { L } from './i18n.ts';

export const FONT = "'B612','PingFang SC','Microsoft YaHei','Noto Sans CJK SC',system-ui,sans-serif";
/** Sizes are for a picture 1200 points wide; `big` makes the words larger where the picture is shown small */
export function sign(c: HTMLCanvasElement, W: number, H: number, T: Theme, { user, more }: Account, s: Fleet, big = 1) {
  const g = c.getContext('2d')!, k = c.width / W, u = (W / 1200) * big, n = more ? user.public_repos : s.repos.size;
  g.setTransform(k, 0, 0, k, 0, 0);
  const shade = g.createLinearGradient(0, H, 0, H - 170 * u);
  shade.addColorStop(0, `${T.bg}f2`);
  shade.addColorStop(1, `${T.bg}00`);
  g.fillStyle = shade;
  g.fillRect(0, H - 170 * u, W, 170 * u);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = T.ink;
  const name = user.name || user.login;
  let size = 44 * u;
  do g.font = `700 ${size}px ${FONT}`; while (g.measureText(name).width > W * 0.63 && --size > 14);
  g.fillText(name, 44 * u, H - 66 * u);
  g.fillStyle = T.dim;
  g.font = `400 ${20 * u}px ${FONT}`;
  g.fillText([`github.com/${user.login}`, L(`${n} ${n === 1 ? 'project' : 'projects'}`, `${n} 个项目`), `★ ${short(s.stars)}${more ? '+' : ''}`].join('   ·   '), 44 * u, H - 32 * u);
  g.textAlign = 'right';
  g.fillStyle = T.hot;
  g.font = `700 ${20 * u}px ${FONT}`;
  g.fillText('Orbitdeck', W - 44 * u, H - 32 * u);
  g.textAlign = 'left';
}
