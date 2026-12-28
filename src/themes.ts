// Four looks. Colours are given once and used by the scene, the instruments and the terminal alike.
export interface Theme {
  id: string;
  name: [string, string];
  bg: string; ink: string; dim: string; line: string; hot: string; cool: string; warn: string;
  star: [string, string, string];
  planets: [string, string][];
  ansi: string[];
}
export const THEMES: Theme[] = [
  {
    id: 'perihelion', name: ['Perihelion', '近日点'],
    bg: '#07090d', ink: '#ece4d2', dim: '#918b7b', line: '#ece4d2', hot: '#ff7b3f', cool: '#86d3c6', warn: '#ffc456',
    star: ['#fff3da', '#ffb057', '#e2491b'],
    planets: [['#c98a54', '#5b3420'], ['#7f97a8', '#28343f'], ['#b2543c', '#3f1a14'], ['#d9c49a', '#6d5836'], ['#6fa08d', '#1f3b35'], ['#b9c9d1', '#48606d'], ['#94809c', '#342a3d'], ['#a8a294', '#3d3a33']],
    ansi: ['#171a20', '#ef6a4b', '#9ccb8c', '#f2bd61', '#7fb2d8', '#c99bd0', '#86d3c6', '#d8d0be', '#5f6168', '#ff8a6b', '#b7e2a6', '#ffd68a', '#a3cdf0', '#e0b7e6', '#a9ebe0', '#fbf5e6'],
  },
  {
    id: 'glacier', name: ['Glacier', '冰川'],
    bg: '#04090f', ink: '#dcecf5', dim: '#7a93a3', line: '#bfe3f5', hot: '#5ec8ff', cool: '#b9a7ff', warn: '#ffd37a',
    star: ['#f4fbff', '#9fdcff', '#2f7fd6'],
    planets: [['#8fb6cf', '#24435a'], ['#cfe2ec', '#5b7686'], ['#6c86b8', '#202d4f'], ['#a7a4d6', '#383563'], ['#7fc4c0', '#1f4a4c'], ['#d7dbe2', '#5d6672'], ['#5f97b8', '#173447'], ['#9db3ad', '#33453f']],
    ansi: ['#0f1a24', '#ff7d8a', '#8fd6a9', '#ffd37a', '#6bbcff', '#b9a7ff', '#76dbe6', '#d2e2ec', '#52687a', '#ff9da7', '#b0ebc5', '#ffe2a6', '#99d1ff', '#d2c6ff', '#a4edf4', '#f6fbff'],
  },
  {
    id: 'phosphor', name: ['Phosphor', '荧光'],
    bg: '#040805', ink: '#c9f5cf', dim: '#6d967a', line: '#9df0ad', hot: '#7dff97', cool: '#d8ff7a', warn: '#ffd75e',
    star: ['#f2ffef', '#a5ff9c', '#1f9e4b'],
    planets: [['#7fc48c', '#1b4227'], ['#aeca8a', '#3c4a24'], ['#5f9f86', '#163a30'], ['#c7e2b8', '#51694a'], ['#4f8f5f', '#112c1b'], ['#93b8a3', '#304a3d'], ['#b3c46e', '#3f4617'], ['#86a886', '#2a3c2a']],
    ansi: ['#0c140e', '#ff8068', '#7dff97', '#e6f06a', '#6fd0b6', '#c3e88d', '#8affd1', '#c4eac9', '#4d6b54', '#ffa391', '#a8ffb9', '#f3fa9d', '#9be9d4', '#dcf7b0', '#b8ffe4', '#efffee'],
  },
  {
    id: 'redshift', name: ['Redshift', '红移'],
    bg: '#0c0507', ink: '#f6ddd6', dim: '#a07d79', line: '#ffb9aa', hot: '#ff4d4d', cool: '#ffb27d', warn: '#ffd166',
    star: ['#fff0e8', '#ff8a66', '#b3123a'],
    planets: [['#c46a5a', '#431b1c'], ['#a8808c', '#3b252f'], ['#d79a7c', '#5a3021'], ['#8a5a6d', '#2b1622'], ['#e0bfae', '#6c4a40'], ['#a3473f', '#350f12'], ['#b99a92', '#483632'], ['#7c6474', '#261c26']],
    ansi: ['#1c0f12', '#ff5c5c', '#c2c97f', '#ffc06a', '#a9a4d9', '#e58ab4', '#e3b196', '#f0d6cf', '#7a5a58', '#ff8585', '#dde5a0', '#ffd696', '#c9c5f0', '#f6b0cf', '#f7cfb8', '#fff6f2'],
  },
];
export const themeOf = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
export const alpha = (h: string, a: number) => `rgb(${rgb(h).map((x) => Math.round(x * 255)).join(' ')} / ${a})`;
