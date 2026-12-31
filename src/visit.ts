// Only on the web page: says what one looks at, and shows a GitHub account as a star system.
import type { Agent, App } from './types.ts';
import { StarSystem } from './system.ts';
import type { Theme } from './themes.ts';
import { ago, clean, fleet, Lost, read, short, type Account, type Fleet } from './github.ts';
import { sign } from './poster.ts';
import { duel, rows, summit } from './versus.ts';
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
  /** The other account, when two are compared, with a picture of its own */
  private rival: Account | null = null;
  private theirs: Fleet | null = null;
  private twin: StarSystem | null = null;
  private second: HTMLCanvasElement | null = null;
  private halfs: { x: number; y: number; w: number; h: number }[] = [];
  /** The field for a second name is open */
  private asking = false;
  private other: string | null = null;
  private worn: Theme | null = null;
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
    addEventListener('popstate', () => { const q = new URLSearchParams(location.search); void this.fly(q.get('github'), false, q.get('vs')); });
  }
  begin(name: string | null, other: string | null = null) {
    if (!name) return;
    // From the first moment an empty sky: nobody should take the invented computer for this account
    this.deck.go(true);
    void this.fly(name, false, other);
  }
  get pair() { return !!this.rival; }
  tick(t: number, fps: number) { if (this.rival) this.twin?.tick(t, fps); }
  sleep(on: boolean) { this.twin?.sleep(on); }
  /** Which of the two pictures lies under the pointer, and where in it */
  under(x: number, y: number) {
    const i = this.rival && this.twin ? this.halfs.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) : -1;
    if (i < 0) return { s: this.space, x, y };
    const s = i ? this.twin! : this.space;
    (i ? this.space : this.twin!).point(0, null);
    return { s, x: x - this.halfs[i].x, y: y - this.halfs[i].y };
  }
  /** Two pictures: side by side, on a phone one above the other */
  halves(w: number, h: number, now: boolean) {
    const tall = w < h * 0.8, head = tall ? 92 : 46, foot = tall ? (this.box.querySelector('footer')?.offsetHeight ?? 110) + 16 : 0, half = tall ? (h - head - foot) / 2 : h;
    this.halfs = tall ? [{ x: 0, y: head, w, h: half }, { x: 0, y: head + half, w, h: half }] : [{ x: 0, y: 0, w: w / 2, h }, { x: w / 2, y: 0, w: w / 2, h }];
    this.box.style.setProperty('--second', `${head + half}px`);
    ([[this.space, document.getElementById('space')!], [this.twin!, this.second!]] as const).forEach(([s, c], i) => {
      const r = this.halfs[i], top = tall ? 58 : 150, low = tall ? 14 : w <= 1120 ? 262 : 222, room = Math.max(90, r.h - top - low);
      Object.assign(c.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, right: 'auto', bottom: 'auto' });
      s.resize(r.w, r.h);
      s.edge = [0, r.w];
      s.least = 0.2;
      s.tilt = Math.min(0.86, Math.max(0.36, (room / r.w) * 1.05));
      s.place({ cx: r.w / 2, cy: top + room / 2, scale: Math.min(1.4, r.w / 1080, room / (1010 * s.tilt)) }, now);
      s.refill();
    });
  }
  /** Everything that belongs to the second picture goes away */
  private alone() {
    this.rival = this.theirs = null;
    this.asking = false;
    this.other = null;
    if (this.second) this.second.hidden = true;
    document.getElementById('space')!.removeAttribute('style');
  }
  private dress() {
    if (!this.twin) return;
    const t = this.deck.colours();
    if (this.worn !== t) this.twin.setTheme((this.worn = t));
    this.twin.world = this.space.world;
    this.twin.calm = this.space.calm;
    this.twin.quiet = this.space.quiet;
  }
  /** Everything fits: beside each other on a wide screen, seen from above on a phone */
  frame(w: number, h: number) {
    const tall = w < h * 0.8, top = tall ? 210 : 70, foot = tall ? 120 : w <= 1120 ? 100 : 66, room = Math.max(120, h - top - foot);
    this.space.least = tall ? 0.2 : 0.4;
    return { cx: w / 2, cy: top + room / 2, scale: tall ? Math.min(w / 1010, room / 960) : Math.min(1.7, w / 1180, room / 560), tilt: tall ? 0.86 : 0.4 };
  }
  words() {
    const b = this.box, [old, old2] = b.querySelectorAll('input'), typed = old?.value ?? '', typed2 = old2?.value ?? '', focus = document.activeElement === old && !!old, focus2 = document.activeElement === old2 && !!old2;
    b.replaceChildren();
    b.classList.toggle('pair', this.pair);
    this.dress();
    const top = el('header');
    const name = el('a', 'name', 'Orbitdeck');
    name.href = HOME;
    top.append(name);
    const f = el('form'), i = el('input'), j = el('input'), go = el('button', 'go', this.busy ? L('Asking GitHub…', '正在查询…') : L('Show', '看看'));
    i.value = this.name ?? typed;
    j.value = this.other ?? typed2;
    this.name = this.other = null;
    for (const [x, s] of [[i, L('GitHub name', 'GitHub 用户名')], [j, L('Second GitHub name', '第二个 GitHub 用户名')]] as const) {
      x.type = 'text';
      x.placeholder = s;
      x.setAttribute('aria-label', s);
      x.spellcheck = false;
      x.autocapitalize = 'off';
      x.autocomplete = 'off';
      x.maxLength = 100;
    }
    go.type = 'submit';
    go.disabled = this.busy;
    f.append(el('span', '', L('Your GitHub as a star system', '把你的 GitHub 变成星系')), i, ...(this.pair || this.asking ? [el('b', 'vs', '×'), j] : []), go);
    f.onsubmit = (e) => { e.preventDefault(); i.blur(); j.blur(); void this.fly(i.value, true, j.isConnected ? j.value : null); };
    const get = el('a', 'get', L('Download', '下载'));
    get.href = L('https://will21133.github.io/orbitdeck/#get', 'https://will21133.github.io/zh/orbitdeck/#get');
    top.append(f, get);
    b.append(top);
    if (this.note) { const p = el('p', 'trouble', this.note); p.setAttribute('role', 'alert'); b.append(p); }
    if (this.who && this.seen && this.rival && this.theirs) this.both(b, this.who, this.seen, this.rival, this.theirs);
    else if (this.who && this.seen) this.about(b, this.who, this.seen);
    else if (this.busy) b.append(el('p', 'what wait', L('Lighting the star…', '正在点亮恒星…')));
    else b.append(el('p', 'what', L('An invented computer. The app shows your real one, with your real terminal.', '这是一台虚构的电脑。装上软件后，显示的是你自己的电脑和真实终端。')));
    if (focus) i.focus();
    else if (focus2) j.focus();
    // The explanation may need more lines now, and the pictures end above it
    if (this.pair && this.twin) this.halves(innerWidth, innerHeight, true);
  }
  private intro({ user, more }: Account, s: Fleet) {
    const who = el('section', 'who-is');
    who.append(el('h1', '', user.name || user.login));
    const years = Math.floor((Date.now() - Date.parse(user.created_at)) / 31_557_600_000);
    const n = more ? user.public_repos : s.repos.size, plus = more ? '+' : '';
    who.append(el('p', 'facts', [L(`${n} ${n === 1 ? 'project' : 'projects'}`, `${n} 个项目`), `★ ${short(s.stars)}${plus}`, L(years < 1 ? 'first year on GitHub' : `${years} ${years === 1 ? 'year' : 'years'} on GitHub`, years < 1 ? '加入 GitHub 不到一年' : `加入 GitHub ${years} 年`)].join('  ·  ')));
    if (s.languages.length) who.append(el('p', 'langs', s.languages.slice(0, 4).map(([l]) => l).join('  ')));
    if (!n) who.append(el('p', 'langs', L('No public projects yet: only the star.', '还没有公开项目，所以只有一颗恒星。')));
    return who;
  }
  private foot(buttons: (act: (cls: string, text: string, f: (b: HTMLButtonElement) => void) => void) => void) {
    const foot = el('footer');
    const w = this.space.world;
    foot.append(el('p', 'key', w === 'stars' ? L('Large planet: many stars. Glowing: worked on lately. Moons: forks. Ships: the latest activity.', '星球大：星多。发光：最近更新过。卫星：被复刻。飞船：最近的动态。') : w === 'abyss' ? L('Large jellyfish: many stars. Glowing: worked on lately. Submarines: the latest activity.', '水母大：星多。发光：最近更新过。潜艇：最近的动态。') : L('High tower: many stars. Many lights: worked on lately. Flying cars: the latest activity.', '楼高：星多。灯多：最近更新过。飞车：最近的动态。')));
    const row = el('div');
    const act = (cls: string, text: string, f: (b: HTMLButtonElement) => void) => { const x = el('button', cls, text); x.type = 'button'; x.onclick = () => f(x); row.append(x); };
    buttons(act);
    foot.append(row);
    return foot;
  }
  private about(b: HTMLElement, a: Account, s: Fleet) {
    const { user } = a;
    b.append(this.intro(a, s), this.foot((act) => {
    act('main', L('Save picture', '存成图片'), (x) => void this.picture(x));
    // The profile of an organisation works in another way
    if (user.type === 'User') act('', L('Put it on my profile', '放进我的 GitHub 主页'), () => void this.profile(user.login));
    act('', L('Compare with…', '和别人比一比'), () => { this.asking = true; this.other = ''; this.words(); this.box.querySelectorAll('input')[1]?.focus(); });
    this.link(act, this.address(user.login));
    act('', L('Next world', '换个世界'), () => { this.deck.world(); });
    act('', L('Colours', '换配色'), () => { this.deck.theme(); });
    act('', L('Back to the computer', '回到示例电脑'), () => void this.fly(null, true));
    }));
  }
  private both(b: HTMLElement, a: Account, x: Fleet, c: Account, y: Fleet) {
    const one = this.intro(a, x), two = this.intro(c, y), score = el('table', 'score');
    two.classList.add('two');
    for (const r of rows(a, x, c, y)) {
      const tr = el('tr'), th = el('th', '', r.what);
      th.scope = 'row';
      tr.append(el('td', r.more === -1 ? 'more' : '', r.a), th, el('td', r.more === 1 ? 'more' : '', r.b));
      score.append(tr);
    }
    b.append(one, two, score, this.foot((act) => {
      act('main', L('Save picture', '存成图片'), (q) => void this.picture(q));
      this.link(act, this.address(a.user.login, c.user.login));
      act('', L('Next world', '换个世界'), () => { this.deck.world(); });
      act('', L('Colours', '换配色'), () => { this.deck.theme(); });
      act('', L(`Only ${a.user.login}`, `只看 ${a.user.login}`), () => void this.fly(a.user.login, true));
    }));
  }
  private link(act: (cls: string, text: string, f: (b: HTMLButtonElement) => void) => void, url: string) {
    act('', L('Copy link', '复制链接'), (x) => { void navigator.clipboard.writeText(url).then(() => this.say(x, L('Copied', '已复制')), () => this.say(x, L('Failed', '复制失败'))); });
  }
  private say(b: HTMLButtonElement, s: string) {
    const old = b.textContent!;
    b.textContent = s;
    setTimeout(() => { if (b.isConnected) b.textContent = old; }, 1600);
  }
  private address(login: string, other = '') {
    const u = new URL(location.href);
    u.search = `?github=${encodeURIComponent(login)}${other ? `&vs=${encodeURIComponent(other)}` : ''}`;
    u.hash = '';
    return u.href;
  }
  async fly(raw: string | null, push: boolean, raw2: string | null = null) {
    const me = ++this.run;
    this.note = '';
    if (!raw?.trim()) {
      this.busy = false;
      this.who = this.seen = null;
      this.alone();
      if (push) history.pushState(null, '', location.pathname);
      document.title = this.title;
      this.name = '';
      this.deck.go(false);
      return this.words();
    }
    const name = clean(raw), name2 = raw2?.trim() ? clean(raw2) : '';
    if (name && name2 && name.toLowerCase() === name2.toLowerCase()) { this.note = L('That is the same account twice.', '两个名字是同一个账号。'); return this.words(); }
    if (!name || name2 === null) { this.note = L('That is no GitHub name. Letters, digits and hyphens only.', '这不是 GitHub 用户名，只能有字母、数字和短横线。'); if (!this.who) this.deck.go(false); return this.words(); }
    this.busy = true;
    this.words();
    try {
      const [a, c] = await Promise.all([read(name), name2 ? read(name2) : null]);
      if (me !== this.run) return;
      this.alone();
      const top = c ? summit(a, c) : 1;
      this.who = a;
      this.seen = fleet(a, Date.now(), ago, top);
      this.name = a.user.login;
      if (c) {
        this.rival = c;
        this.theirs = fleet(c, Date.now(), ago, top);
        this.other = c.user.login;
        if (!this.twin) {
          this.second = el('canvas', 'second');
          this.second.setAttribute('aria-hidden', 'true');
          document.getElementById('space')!.after(this.second);
          this.twin = new StarSystem(this.second, (this.worn = this.deck.colours()));
          this.twin.ignite();
        }
        this.second!.hidden = false;
        this.dress();
      }
      this.busy = false;
      if (push) history.pushState(null, '', this.address(a.user.login, c?.user.login));
      document.title = `${a.user.login}${c ? ` × ${c.user.login}` : ''} · Orbitdeck`;
      this.deck.go(true);
      for (const [s, f, i] of [[this.space, this.seen, 0], [this.twin, this.theirs, 1]] as const) {
        if (!s || !f) continue;
        s.onpick = (p) => this.open(p, i);
        s.onship = (q) => this.ship(q, f);
        s.onstar = () => this.open(null, i);
        s.feed(f.stats);
        s.crew(f.crew);
        s.flash(0.9);
      }
    } catch (e) {
      if (me !== this.run) return;
      this.busy = false;
      this.note = e instanceof Lost ? e.message : L('Something went wrong.', '出错了。');
      if (!this.who) this.deck.go(false);
    }
    this.words();
  }
  private ship(a: Agent, f: Fleet) {
    const r = f.repos.get(a.dir);
    if (r) return this.fill(r.full_name, r.description ?? '', [[a.steps[0].tool, a.steps[0].target]], r.html_url, innerWidth / 2, innerHeight / 2);
    this.fill(a.project, '', [[a.steps[0].tool, a.steps[0].target]], `https://github.com/${a.dir}`, innerWidth / 2, innerHeight / 2);
  }
  private open(p: { app: App; x: number; y: number } | null, side: 0 | 1) {
    const r = p && (side ? this.theirs : this.seen)?.repos.get(p.app.id), at = this.pair ? this.halfs[side] : { x: 0, y: 0 };
    this.card.hidden = !r;
    if (!p || !r) return;
    this.fill(r.name, r.description ?? '', [[L('Stars', '星'), short(r.stargazers_count)], [L('Forks', '复刻'), short(r.forks_count)], [L('Language', '语言'), r.language ?? '–'], [L('Last push', '最近更新'), ago(r.pushed_at)], ...(r.archived ? [[L('State', '状态'), L('archived', '已归档')] as [string, string]] : [])], r.html_url, p.x + at.x, p.y + at.y);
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
    let s: HTMLCanvasElement;
    if (this.rival && this.theirs && this.twin) {
      const half = (q: StarSystem) => q.still(W / 2, H, { cx: W / 4, cy: 220, scale: 0.55 }, [0, W / 2], 0.7);
      s = duel(half(this.space), half(this.twin), W, H, T, [this.who, this.rival], rows(this.who, this.seen, this.rival, this.theirs));
    } else {
      s = this.space.still(W, H, { cx: 640, cy: 322, scale: 1.04 }, [0, W], 0.42);
      sign(s, W, H, T, this.who, this.seen);
    }
    const blob = await new Promise<Blob | null>((r) => s.toBlob(r, 'image/png'));
    if (!blob) return this.say(b, L('Failed', '失败'));
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${user.login}${this.rival ? `-${this.rival.user.login}` : ''}-orbitdeck.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    this.say(b, L('Saved', '已保存'));
  }
}
