import type { Lang } from './i18n.ts';
export interface Settings { theme: string; world: string; mode: 'bridge' | 'work'; size: number; font: string; shell: string; agents: boolean; calm: boolean; smooth: boolean; chime: boolean; quiet: boolean; lang: Lang }
const KEY = 'orbitdeck';
const base = (): Settings => ({ theme: 'perihelion', world: 'stars', mode: 'bridge', size: 13, font: '', shell: '', agents: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, smooth: false, chime: false, quiet: false, lang: navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en' });
export function load(): Settings {
  const s = base();
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const k of Object.keys(s) as (keyof Settings)[]) if (typeof x[k] === typeof s[k]) (s as any)[k] = x[k];
  } catch { /* start afresh */ }
  s.size = Math.min(28, Math.max(9, Math.round(s.size)));
  return s;
}
export function save(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not remembered */ }
}
