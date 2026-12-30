// Only on the web page: says what one looks at, and shows a GitHub account as a star system.
import type { Agent, App } from './types.ts';
import type { StarSystem } from './system.ts';
import type { Theme } from './themes.ts';
import { ago, clean, fleet, Lost, read, short, type Account, type Fleet } from './github.ts';
import { sign } from './poster.ts';
import { create, line, workflow, type Look } from './card.ts';
import { getLang, L } from './i18n.ts';

const HOME = 'https://github.com/will21133/orbitdeck';
interface Deck { go(on: boolean): void; world(): void; theme(): void; colours(): Theme }
const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = '') => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export class Visitor {
  readonly box = el('div', 'visit');
  private space: StarSystem;
  private card: HTMLElement;
  private deck: Deck;
  private who: Account | null = null;
  private seen: Fleet | null = null;
  private note = '';
  private busy = false;
  private run = 0;
  private title = document.title;
  /** What stands in the field after an answer, instead of what was typed */
  private name: string | null = null;
  constructor(space: StarSystem, card: HTMLElement, deck: Deck) {
    this.space = space;
    this.card = card;
    this.deck = deck;
    addEventListener('popstate', () => void this.fly(new URLSearchParams(location.search).get('github'), false));
  }
  begin(name: string | null) {
    if (!name) return;
    // From the first moment an empty sky: nobody should take the invented computer for this account
    this.deck.go(true);
    void this.fly(name, false);
  }
  /** Everything fits: beside each other on a wide screen, seen from above on a phone */
  frame(w: number, h: number) {
    const tall = w < h * 0.8, top = tall ? 210 : 70, foot = tall ? 120 : w <= 1120 ? 100 : 66, room = Math.max(120, h - top - foot);
    this.space.least = tall ? 0.2 : 0.4;
    return { cx: w / 2, cy: top + room / 2, scale: tall ? Math.min(w / 1010, room / 960) : Math.min(1.7, w / 1180, room / 560), tilt: tall ? 0.86 : 0.4 };
  }
  words() {
    const b = this.box, old = b.querySelector('input'), typed = old?.value ?? '', focus = document.activeElement === old;
    b.replaceChildren();
    const top = el('header');
    const name = el('a', 'name', 'Orbitdeck');
    name.href = HOME;
    top.append(name);
    const f = el('form'), i = el('input'), go = el('button', 'go', this.busy ? L('Asking GitHub…', '正在查询…') : L('Show', '看看'));
    i.type = 'text';
    i.value = this.name ?? typed;
    this.name = null;
    i.placeholder = L('GitHub name', 'GitHub 用户名');
    i.setAttribute('aria-label', L('GitHub name', 'GitHub 用户名'));
    i.spellcheck = false;
    i.autocapitalize = 'off';
    i.autocomplete = 'off';
    i.maxLength = 100;
    go.type = 'submit';
    go.disabled = this.busy;
    f.append(el('span', '', L('Your GitHub as a star system', '把你的 GitHub 变成星系')), i, go);
    f.onsubmit = (e) => { e.preventDefault(); i.blur(); void this.fly(i.value, true); };
    const get = el('a', 'get', L('Download', '下载'));
    get.href = L('https://will21133.github.io/orbitdeck/#get', 'https://will21133.github.io/zh/orbitdeck/#get');
    top.append(f, get);
    b.append(top);
    if (this.note) { const p = el('p', 'trouble', this.note); p.setAttribute('role', 'alert'); b.append(p); }
    if (this.who && this.seen) this.about(b, this.who, this.seen);
    else if (this.busy) b.append(el('p', 'what wait', L('Lighting the star…', '正在点亮恒星…')));
    else b.append(el('p', 'what', L('An invented computer. The app shows your real one, with your real terminal.', '这是一台虚构的电脑。装上软件后，显示的是你自己的电脑和真实终端。')));
    if (focus) i.focus();
  }
  private about(b: HTMLElement, { user, more }: Account, s: Fleet) {
    const who = el('section', 'who-is');
    who.append(el('h1', '', user.name || user.login));
    const years = Math.floor((Date.now() - Date.parse(user.created_at)) / 31_557_600_000);
    const n = more ? user.public_repos : s.repos.size, plus = more ? '+' : '';
    who.append(el('p', '', [L(`${n} ${n === 1 ? 'project' : 'projects'}`, `${n} 个项目`), `★ ${short(s.stars)}${plus}`, L(years < 1 ? 'first year on GitHub' : `${years} ${years === 1 ? 'year' : 'years'} on GitHub`, years < 1 ? '加入 GitHub 不到一年' : `加入 GitHub ${years} 年`)].join('  ·  ')));
    if (s.languages.length) who.append(el('p', 'langs', s.languages.slice(0, 4).map(([l]) => l).join('  ')));
    if (!n) who.append(el('p', 'langs', L('No public projects yet: only the star.', '还没有公开项目，所以只有一颗恒星。')));
    const foot = el('footer');
    const w = this.space.world;
    foot.append(el('p', 'key', w === 'stars' ? L('Large planet: many stars. Glowing: worked on lately. Moons: forks. Ships: the latest activity.', '星球大：星多。发光：最近更新过。卫星：被复刻。飞船：最近的动态。') : w === 'abyss' ? L('Large jellyfish: many stars. Glowing: worked on lately. Submarines: the latest activity.', '水母大：星多。发光：最近更新过。潜艇：最近的动态。') : L('High tower: many stars. Many lights: worked on lately. Flying cars: the latest activity.', '楼高：星多。灯多：最近更新过。飞车：最近的动态。')));
    const row = el('div');
    const act = (cls: string, text: string, f: (b: HTMLButtonElement) => void) => { const x = el('button', cls, text); x.type = 'button'; x.onclick = () => f(x); row.append(x); };
    act('main', L('Save picture', '存成图片'), (x) => void this.picture(x));
    // The profile of an organisation works in another way
    if (user.type === 'User') act('', L('Put it on my profile', '放进我的 GitHub 主页'), () => void this.profile(user.login));
    act('', L('Copy link', '复制链接'), (x) => { void navigator.clipboard.writeText(this.address(user.login)).then(() => this.say(x, L('Copied', '已复制')), () => this.say(x, L('Failed', '复制失败'))); });
    act('', L('Next world', '换个世界'), () => { this.deck.world(); });
    act('', L('Colours', '换配色'), () => { this.deck.theme(); });
    act('', L('Back to the computer', '回到示例电脑'), () => void this.fly(null, true));
    foot.append(row);
    b.append(who, foot);
  }
  private say(b: HTMLButtonElement, s: string) {
    const old = b.textContent!;
    b.textContent = s;
    setTimeout(() => { if (b.isConnected) b.textContent = old; }, 1600);
  }
  private address(login: string) {
    const u = new URL(location.href);
    u.search = `?github=${encodeURIComponent(login)}`;
    u.hash = '';
    return u.href;
  }
  async fly(raw: string | null, push: boolean) {
    const me = ++this.run;
    this.note = '';
    if (!raw?.trim()) {
      this.busy = false;
      this.who = this.seen = null;
      if (push) history.pushState(null, '', location.pathname);
      document.title = this.title;
      this.name = '';
      this.deck.go(false);
      return this.words();
    }
    const name = clean(raw);
    if (!name) { this.note = L('That is no GitHub name. Letters, digits and hyphens only.', '这不是 GitHub 用户名，只能有字母、数字和短横线。'); if (!this.who) this.deck.go(false); return this.words(); }
    this.busy = true;
    this.words();
    try {
      const a = await read(name);
      if (me !== this.run) return;
      this.who = a;
      this.seen = fleet(a);
      this.name = a.user.login;
      this.busy = false;
      if (push) history.pushState(null, '', this.address(a.user.login));
      document.title = `${a.user.login} · Orbitdeck`;
      this.deck.go(true);
      this.space.onpick = (p) => this.open(p);
      this.space.onship = (s) => this.ship(s);
      this.space.onstar = () => this.open(null);
      this.space.feed(this.seen.stats);
      this.space.crew(this.seen.crew);
      this.space.flash(0.9);
    } catch (e) {
      if (me !== this.run) return;
      this.busy = false;
      this.note = e instanceof Lost ? e.message : L('Something went wrong.', '出错了。');
      if (!this.who) this.deck.go(false);
    }
    this.words();
  }
  private ship(a: Agent) {
    const r = this.seen?.repos.get(a.dir);
    if (r) return this.fill(r.full_name, r.description ?? '', [[a.steps[0].tool, a.steps[0].target]], r.html_url, innerWidth / 2, innerHeight / 2);
    this.fill(a.project, '', [[a.steps[0].tool, a.steps[0].target]], `https://github.com/${a.dir}`, innerWidth / 2, innerHeight / 2);
  }
  private open(p: { app: App; x: number; y: number } | null) {
    const r = p && this.seen?.repos.get(p.app.id);
    this.card.hidden = !r;
    if (!p || !r) return;
    this.fill(r.name, r.description ?? '', [[L('Stars', '星'), short(r.stargazers_count)], [L('Forks', '复刻'), short(r.forks_count)], [L('Language', '语言'), r.language ?? '–'], [L('Last push', '最近更新'), ago(r.pushed_at)], ...(r.archived ? [[L('State', '状态'), L('archived', '已归档')] as [string, string]] : [])], r.html_url, p.x, p.y);
  }
  private fill(title: string, text: string, rows: [string, string][], url: string, x: number, y: number) {
    const c = this.card, dl = el('dl');
    c.replaceChildren(el('h3', '', title));
    if (text) c.append(el('p', '', text.length > 160 ? `${text.slice(0, 158)}…` : text));
    for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
    const a = el('a', 'act', L('Open on GitHub', '在 GitHub 上打开'));
    // Only GitHub itself, whatever the answer said
    a.href = url.startsWith('https://github.com/') ? url : 'https://github.com';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    c.append(dl, a);
    c.hidden = false;
    const w = 224, left = x + 26 + w > innerWidth ? x - w - 26 : x + 26;
    c.style.transform = `translate(${Math.min(innerWidth - w - 8, Math.max(8, left))}px, ${Math.max(60, Math.min(innerHeight - c.offsetHeight - 12, y - 40))}px)`;
  }
  /** Two steps, both on GitHub itself and done by the person */
  private async profile(login: string) {
    document.querySelector('dialog')?.remove();
    const d = el('dialog', 'profile'), look: Look = { user: login, world: this.space.world, theme: this.deck.colours().id, lang: getLang() };
    const link = (cls: string, text: string, url: string) => { const a = el('a', cls, text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
    const steps = el('ol'), step = (title: string, text: string, ...more: HTMLElement[]) => { const li = el('li'); li.append(el('b', '', title), el('p', '', text), ...more); steps.append(li); };
    const copier = (name: string, text: string, shown?: HTMLElement) => {
      const b = el('button', 'act', name);
      b.type = 'button';
      b.onclick = () => void navigator.clipboard.writeText(text).then(() => this.say(b, L('Copied', '已复制')), () => { if (shown) getSelection()!.selectAllChildren(shown); this.say(b, shown ? L('Press Ctrl+C or ⌘C', '请按 Ctrl+C 或 ⌘C') : L('Failed', '复制失败')); });
      return b;
    };
    const paint = (branch: string | null) => {
      steps.replaceChildren();
      if (branch === null) step(L('Make the project of your profile', '新建主页项目'), L(`GitHub shows the README of a public project called “${login}” on your profile. You have none yet. Tick “Add README” there, then come back.`, `GitHub 会把名为“${login}”的公开项目的说明文件显示在你的主页上，你还没有这个项目。新建时请勾选“Add README”，建好后再回到这里。`), link('act', L('Make it on GitHub', '去 GitHub 新建'), `https://github.com/new?name=${login}&visibility=public`));
      step(L('Add the daily update', '添加每日更新'), L('Opens GitHub with a file filled in. Choose “Commit changes” there. It draws your star system once now and then every day, on a branch of its own. Should the file be empty, copy its content from here.', '会打开 GitHub，文件内容已经填好，点“Commit changes”就行。它会马上画一次，以后每天更新，图片放在单独的分支里。如果打开后内容是空的，就从这里复制过去。'), link('act', L('Open on GitHub', '在 GitHub 上打开'), create(look, branch ?? 'main')), copier(L('Copy the content', '复制文件内容'), workflow(look)));
      const code = el('code', '', line(look)), copy = copier(L('Copy the line', '复制这一行'), line(look), code), row = el('div');
      row.append(copy, link('act', L('Open the README', '打开 README'), `https://github.com/${login}/${login}/edit/${encodeURIComponent(branch ?? 'main')}/README.md`));
      step(L('Put the picture into your README', '把图片放进 README'), L('Paste this line where you want the picture. It appears about a minute after the first update.', '把这一行粘贴到想放图的位置。第一次更新完成后约一分钟就能看到。'), code, row);
    };
    const close = el('button', 'done', L('Done', '完成')), foot = el('footer');
    close.type = 'button';
    close.onclick = () => d.close();
    foot.append(close);
    d.append(el('h2', '', L('Your star system on your GitHub profile', '把星系放进你的 GitHub 主页')), el('p', 'say', L('For the account that is yours. It takes the world and the colours you see now.', '需要登录这个账号来操作。会使用你现在看到的世界和配色。')), steps, foot);
    paint('main');
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    // Is there such a project, and what is its main branch called?
    const r = await fetch(`https://api.github.com/repos/${login}/${login}`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null);
    if (!d.isConnected || !r) return;
    if (r.status === 404) paint(null);
    else if (r.ok) paint(String((await r.json()).default_branch || 'main'));
  }
  /** 1200 × 630, as previews of links are shown everywhere */
  private async picture(b: HTMLButtonElement) {
    if (!this.who || !this.seen) return;
    const W = 1200, H = 630, T = this.deck.colours(), { user } = this.who;
    const s = this.space.still(W, H, { cx: 640, cy: 322, scale: 1.04 }, [0, W], 0.42);
    sign(s, W, H, T, this.who, this.seen);
    const blob = await new Promise<Blob | null>((r) => s.toBlob(r, 'image/png'));
    if (!blob) return this.say(b, L('Failed', '失败'));
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${user.login}-orbitdeck.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    this.say(b, L('Saved', '已保存'));
  }
}
