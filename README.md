# Orbitdeck: a sci-fi terminal that shows your computer as a living world

**English** · [简体中文](README.zh-CN.md)

A real terminal and system monitor for macOS, Windows and Linux. Your processor is a star. Every program is a planet. Your AI coding agents are ships, and you can see what each of them is doing.

![Orbitdeck starts: the star is lit, programs become planets, then a deep sea and a night city](docs/images/orbitdeck.webp)

**[Try it in the browser](https://will21133.github.io/orbitdeck/play/)**, nothing to install. The page shows an invented computer. Or type a GitHub name there and see that account as a star system: projects are planets, the latest activity is ships. **Compare with…** puts a second account beside it, on the same scale, and saves both as one picture. Your browser asks GitHub directly, for public data only.

In the app, everything in the picture is real data from your own computer. The star burns brighter when the processor works harder. A planet grows with the memory its program holds, glows when it is busy, and has moons if the program has many helpers. Light that falls inwards is what you download.

If you miss [eDEX-UI](https://github.com/GitSquared/edex-ui), which was archived in 2021, this was made for you. It is a new program with a look of its own. It shares no code with eDEX-UI and is not affiliated with it.

## What it does

**One computer, three worlds.** The same data as a star system, a deep sea or a night city. Four colour schemes work in all of them.

| Star system | Deep sea | Night city |
|---|---|---|
| ![Star system](docs/images/w-stars.webp) | ![Deep sea with programs as jellyfish](docs/images/w-abyss.webp) | ![Night city with programs as towers](docs/images/w-city.webp) |
| programs are planets | programs are jellyfish | programs are towers |

**It knows your AI coding agents.** Each one is a ship with its project and its present step. It turns yellow when it waits for you. Click it, and you are in its terminal tab.

- With every step: Claude Code, Codex, Gemini CLI, Qwen Code
- Whether they run and are busy: opencode, Aider, Goose, Cursor CLI, Copilot CLI, Amp, Crush, Droid, Kimi, Kiro, Auggie, OpenHands, Plandex

**Ask your computer.** Press <kbd>⌘J</kbd> and ask “What made the fan loud?”. An AI tool that you have installed already answers from the measurements of the last 30 minutes, and the programs it names are circled in the picture. Works with Claude Code, Codex, Gemini CLI, and with Ollama if nothing should leave your computer.

![The question what made the fan loud, answered, and both programs circled in the picture](docs/images/ask.webp)

**A black box.** Something slowed the computer down, and when you look it is gone? Drag the strip back, and the whole picture shows that moment. Unusual events are marked: who took the processor, who grew, who was opened or closed.

![Looking back 13 minutes: ffmpeg took half of the processor](docs/images/blackbox.webp)

**Your agents can use it too.** Orbitdeck has an MCP server. An agent can check why the computer is slow, leave you a message when a long task is done, or point at a program in the picture. It can neither type into your terminals nor end a program.

**A terminal you can work in.** Tabs, true colour, links, Chinese and emoji, 10,000 lines of history. <kbd>⌘E</kbd> gives the terminal most of the window.

## Two GitHub accounts side by side

[![Two GitHub accounts as star systems side by side, with stars, projects and followers compared](docs/images/versus.webp)](https://will21133.github.io/orbitdeck/play/?github=torvalds&vs=gvanrossum)

Both use one scale: projects with equally many stars are equally large planets. Open [the page](https://will21133.github.io/orbitdeck/play/), type two names, and save the picture or copy the link. This one shows public data; neither person has anything to do with Orbitdeck.

## Your star system on your GitHub profile

[![A GitHub account as a star system that moves](docs/images/card.webp)](https://will21133.github.io/orbitdeck/play/?github=will21133)

A moving picture for the README of your profile, made anew every day. Planets are your projects, the largest has the most stars, those that glow were worked on lately, ships are the latest activity. A click opens it live.

Open [the page](https://will21133.github.io/orbitdeck/play/), type your GitHub name, choose a world and colours, and press **Put it on my profile**. It leads you through two steps. By hand:

1. In the repository named like your account, add `.github/workflows/orbitdeck.yml`:

```yaml
name: Orbitdeck card
on:
  schedule:
    - cron: '17 5 * * *'
  workflow_dispatch:
  push:
    paths: ['.github/workflows/orbitdeck.yml']
permissions:
  contents: write
jobs:
  card:
    runs-on: ubuntu-latest
    steps:
      - uses: will21133/orbitdeck/card@card-v1
        with:
          world: stars        # stars, abyss, city
          theme: perihelion   # perihelion, glacier, phosphor, redshift
          lang: en            # en, zh
```

2. In your README, with your name in place of `NAME`:

```markdown
[![My projects as a star system](https://raw.githubusercontent.com/NAME/NAME/orbitdeck-card/orbitdeck.webp)](https://will21133.github.io/orbitdeck/play/?github=NAME)
```

It runs on GitHub's machines with your own account, reads public data only, and writes nothing but the branch `orbitdeck-card`. That branch always holds one commit with two pictures, so your repository does not grow. `orbitdeck.png` beside it does not move. To stop, delete the file and the branch.

## Compared with eDEX-UI

| | eDEX-UI | Orbitdeck |
|---|---|---|
| State | archived since October 2021 | new, version 0.1 |
| Built with | Electron | Tauri, uses the web view of the system |
| Pictures | one layout, a globe | three worlds, two layouts |
| AI agents | no | 17 tools, with steps for four of them |
| Look back in time | no | the last 30 minutes |
| Ask why it is slow | no | yes, with your own AI tool |
| Internet | looks up your address and place | none of its own |
| Touch keyboard, file browser | yes | no |

## Install

Take the file for your system from the [releases page](https://github.com/will21133/orbitdeck/releases/latest).

- **macOS**: open the `.dmg` and drag Orbitdeck to Applications. It is not notarised by Apple. The first time macOS will refuse: open System Settings → Privacy & Security and choose “Open Anyway”.
- **Windows**: run the installer. SmartScreen may warn: More info → Run anyway.
- **Linux**: `.deb` or `.AppImage`.

The Mac file runs on Apple chips and on Intel. For Windows and Linux there are files for x64 and ARM.

## Connect an AI tool

In the settings, one click copies the right line for your computer. On a Mac it is:

```bash
claude mcp add --scope user orbitdeck -- "/Applications/Orbitdeck.app/Contents/MacOS/orbitdeck" mcp
```

| Tool | What it is for |
|---|---|
| `computer_status` | load, memory, temperature, the largest programs, events of the last 30 minutes |
| `agents_status` | which agents work on what, so that two do not do the same |
| `tell_person` | a message on your screen |
| `point_at_app` | a mark and a note at a program |
| `change_view` | world, colours, or a moment in the past |

## Keys

| | macOS | Windows, Linux |
|---|---|---|
| Large picture or large terminal | <kbd>⌘E</kbd> | <kbd>Ctrl Shift E</kbd> |
| Next world | <kbd>⌘⇧E</kbd> | <kbd>Ctrl Shift O</kbd> |
| Ask the computer | <kbd>⌘J</kbd> | <kbd>Ctrl Shift J</kbd> |
| New tab, close tab | <kbd>⌘T</kbd> <kbd>⌘W</kbd> | <kbd>Ctrl Shift T</kbd> <kbd>Ctrl Shift W</kbd> |
| Hide all names, for pictures | <kbd>⌘⇧H</kbd> | in the settings |

## Privacy

- Orbitdeck itself never goes online. There is no account and no tracking.
- From the logs of AI tools it takes the name of a tool, of a file, and of a program. Never what you or the agent wrote.
- “Ask” sends the names and the load of your programs to the AI tool you chose, under your own account, and only when you ask.
- The black box lives in memory and is gone when you quit.
- The door for AI tools is open on this computer only, and only for programs that can read a file in your own folder.

## Good to know

- Version 0.1. The Mac version has been tried on one computer, with an M1 Pro. The versions for Windows and Linux are built and checked automatically, but nobody has worked with them for a day yet.
- It draws 30 pictures a second, 20 on battery or when nobody touches anything for three minutes, 12 in the background and none when hidden. You can choose 60. On a computer that cannot keep up it draws coarser pictures by itself.
- The whole picture is one layer, drawn by the graphics chip. On the M1 Pro the program itself needs about a quarter of one processor core at full size. It cannot be as frugal as a plain terminal: if you want that, `⌘E` and “Little motion” help.
- Temperature and battery are missing on computers that do not tell them.
- Agents are followed through the logs their makers write. If a maker changes the format, their steps may be missing until the next version.

## Build it yourself

You need Node 22 and [Rust](https://rustup.rs).

```bash
npm install
npm run app          # development
npm run desktop      # a disk image on macOS
npm test && (cd src-tauri && cargo test --lib)
```

`npm run dev` opens the picture with an invented computer in a browser. That is where the pictures on this page come from.

## Licence

GPL-3.0-or-later. Fonts: B612, drawn for the cockpits of Airbus, and JetBrains Mono, both under the SIL Open Font License.
