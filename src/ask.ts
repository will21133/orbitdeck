// Ask the computer about itself. The answer comes from an AI tool that is installed here already.
import type { Source } from './types.ts';
import { getLang, L } from './i18n.ts';

const KEY = 'orbitdeck.asks';
export class Ask {
  private src: Source;
  private box: HTMLElement;
  private tools: { id: string; name: string }[] | null = null;
  private use = '';
  private run = 0;
  /** Is told the names of programs that stand in the answer */
  onnames: (names: string[]) => void = () => {};
  onclose = () => {};
  constructor(src: Source, box: HTMLElement) {
    this.src = src;
    this.box = box;
    try { this.use = localStorage.getItem(KEY) ?? ''; } catch { /* the first one, then */ }
  }
  get open() { return !this.box.hidden; }
  async show() {
    if (this.open) return this.box.querySelector('input')?.focus();
    this.box.hidden = false;
    const tips = [L('Why is my computer slow?', '电脑为什么变慢？'), L('What made the fan loud?', '刚才风扇为什么响？'), L('What can I close?', '哪些软件可以关掉？')];
    this.box.innerHTML = `<form><input type="text" maxlength="400" placeholder="${L('Ask this computer something', '问问这台电脑')}" aria-label="${L('Question', '问题')}"><button type="submit">${L('Ask', '提问')}</button></form><p class="tips">${tips.map((t) => `<button type="button">${t}</button>`).join('')}</p><div class="answer" aria-live="polite"></div><footer><span class="who"></span><span class="note"></span></footer>`;
    const form = this.box.querySelector('form')!, input = this.box.querySelector('input')!;
    form.onsubmit = (e) => { e.preventDefault(); void this.ask(input.value); };
    for (const b of this.box.querySelectorAll<HTMLButtonElement>('.tips button')) b.onclick = () => { input.value = b.textContent!; void this.ask(input.value); };
    input.focus();
    if (!this.tools) this.tools = await this.src.tools().catch(() => []);
    if (!this.tools.some((t) => t.id === this.use)) this.use = this.tools[0]?.id ?? '';
    this.who();
  }
  private who() {
    const w = this.box.querySelector('.who'), n = this.box.querySelector('.note');
    if (!w || !n) return;
    w.replaceChildren(...this.tools!.map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t.name; b.setAttribute('aria-pressed', String(t.id === this.use)); b.onclick = () => { this.use = t.id; try { localStorage.setItem(KEY, t.id); } catch { /* not remembered */ } this.who(); }; return b; }));
    const t = this.tools!.find((x) => x.id === this.use);
    n.textContent = !t ? L('Needs Claude Code, Codex, Gemini CLI or Ollama on this computer.', '需要这台电脑装有 Claude Code、Codex、Gemini CLI 或 Ollama。') : t.id === 'demo' ? L('An invented computer with a prepared answer', '示例电脑，回答是预先写好的') : t.id === 'ollama' ? L('Stays on this computer', '数据不离开这台电脑') : L(`Sends names and load of running programs to ${t.name}, with your own account`, `会用你自己的账号，把软件名称和占用数字发给 ${t.name}`);
  }
  private async ask(q: string) {
    if (!q.trim() || !this.use) return;
    const me = ++this.run, out = this.box.querySelector<HTMLElement>('.answer')!;
    out.className = 'answer thinking';
    out.textContent = L('Looking at the last 30 minutes…', '正在查看最近 30 分钟…');
    this.onnames([]);
    let all = '';
    const paint = () => {
      out.className = 'answer';
      out.replaceChildren(...all.trim().split(/(\[\[[^\]]*\]\])/).map((p) => { const m = p.match(/^\[\[(.*)\]\]$/); if (!m) return document.createTextNode(p.replace(/\[\[?[^\]]*$/, '')); const b = document.createElement('b'); b.textContent = m[1]; return b; }));
      this.onnames([...all.matchAll(/\[\[(.+?)\]\]/g)].map((m) => m[1]));
    };
    try {
      await this.src.ask(this.use, q, getLang() === 'zh', (s) => { if (me === this.run && this.open) all += s, paint(); });
    } catch (e) {
      if (me !== this.run || !this.open) return;
      out.className = 'answer bad';
      const m = String((e as Error)?.message ?? e);
      const name = this.tools?.find((t) => t.id === this.use)?.name ?? '';
      const out1 = /log ?in|logged|auth|api key|credential|401/i.test(m);
      out.textContent = m === 'stopped' ? '' : out1 ? L(`${name} is not signed in. Open a tab, start “${this.use}” once and sign in there, then ask again.`, `${name} 还没有登录。请新开一个标签页，运行一次 “${this.use}” 并登录，然后再问。`) : `${L('No answer', '没有得到回答')}: ${m}`;
    }
  }
  close() {
    if (!this.open) return;
    this.run++;
    this.src.stop();
    this.box.hidden = true;
    this.box.replaceChildren();
    this.onclose();
  }
}
