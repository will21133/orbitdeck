export type Lang = 'en' | 'zh';
let lang: Lang = 'en';
export const setLang = (l: Lang) => { lang = l; document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'; };
export const getLang = () => lang;
export const L = (en: string, zh: string) => (lang === 'zh' ? zh : en);
