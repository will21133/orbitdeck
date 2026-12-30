// What somebody needs to put the star system on their GitHub profile.
export interface Look { user: string; world: string; theme: string; lang: string }
export const BRANCH = 'orbitdeck-card', FILE = '.github/workflows/orbitdeck.yml', PAGE = 'https://will21133.github.io/orbitdeck/play/';
/** Not everybody at the same minute */
const minute = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1440, 7);
export function workflow({ user, world, theme, lang }: Look): string {
  const m = minute(user.toLowerCase());
  return `name: Orbitdeck card
on:
  schedule:
    - cron: '${m % 60} ${Math.floor(m / 60)} * * *'
  workflow_dispatch:
  push:
    paths: ['${FILE}']
permissions:
  contents: write
jobs:
  card:
    runs-on: ubuntu-latest
    steps:
      - uses: will21133/orbitdeck/card@card-v1
        with:
          world: ${world}
          theme: ${theme}
          lang: ${lang}
`;
}
const extra = ({ user, world, theme }: Look) => `?github=${user}${world === 'stars' ? '' : `&world=${world}`}${theme === 'perihelion' ? '' : `&theme=${theme}`}`;
export const line = (l: Look) => `[![${l.lang === 'zh' ? '我的项目组成的星系' : 'My projects as a star system'}](https://raw.githubusercontent.com/${l.user}/${l.user}/${BRANCH}/orbitdeck.webp)](${PAGE}${extra(l)})`;
export const create = (l: Look, branch: string) => `https://github.com/${l.user}/${l.user}/new/${encodeURIComponent(branch)}?filename=${encodeURIComponent(FILE)}&value=${encodeURIComponent(workflow(l))}`;
