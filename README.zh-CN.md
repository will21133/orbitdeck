# Orbitdeck 轨道驾驶舱：把电脑变成星系的科幻终端

[English](README.md) · **简体中文**

一个真正能用的终端兼电脑状态监视器，支持 macOS、Windows 和 Linux。处理器是恒星，每个软件是一颗行星，AI 编程助手是飞船，它们正在做什么一眼就能看到。

![Orbitdeck 启动：恒星点亮，软件变成行星，然后切换到深海和夜城](docs/images/orbitdeck.webp)

**[在线试玩](https://will21133.github.io/orbitdeck/play/?lang=zh)**，不用安装。网页上是一台虚构的电脑。也可以输入 GitHub 用户名，把那个账号变成星系：项目是行星，最近的动态是飞船。点“和别人比一比”，可以把第二个账号并排放在旁边，用同一把尺子比，还能存成一张图。你的浏览器会直接向 GitHub 查询，只读公开信息。

在软件里，画面中的一切都来自你电脑的真实数据。处理器越忙，恒星越亮；软件占内存越多，行星越大，忙起来会发光，子进程多的还带卫星；往里落的光点是下载的数据。

如果你怀念 2021 年停更的 [eDEX-UI](https://github.com/GitSquared/edex-ui)，这个就是为你做的。它是全新的程序，画面自己设计，没有使用 eDEX-UI 的代码，也和它没有隶属关系。

## 能做什么

**一台电脑，三个世界。** 同一套数据，可以是星系、深海或夜城，都能搭配四种配色。

| 星系 | 深海 | 夜城 |
|---|---|---|
| ![星系](docs/images/w-stars.webp) | ![软件是水母的深海](docs/images/w-abyss.webp) | ![软件是高楼的夜城](docs/images/w-city.webp) |
| 软件是行星 | 软件是水母 | 软件是高楼 |

**认识你的 AI 编程助手。** 每个助手是一艘飞船，旁边写着项目和当前这一步。等你回话时会变黄，点一下就跳到它所在的终端标签页。

- 能看到每一步：Claude Code、Codex、Gemini CLI、Qwen Code
- 能看到是否在运行、忙不忙：opencode、Aider、Goose、Cursor CLI、Copilot CLI、Amp、Crush、Droid、Kimi、Kiro、Auggie、OpenHands、Plandex

**直接问电脑。** 按 <kbd>⌘J</kbd>，问“刚才风扇为什么响？”。你已经装好的 AI 工具会根据最近 30 分钟的测量数据回答，提到的软件会在画面里圈出来。支持 Claude Code、Codex、Gemini CLI；不想让数据离开电脑，可以用 Ollama。

![问风扇为什么响，回答里提到的两个软件在画面里被圈出](docs/images/ask-zh.webp)

**黑匣子。** 电脑突然卡了一下，等你去看又没事了？把时间条往回拖，整个画面就回到那一刻。谁占了处理器、谁的内存暴涨、谁被打开或关闭，都有标记。

![回看 13 分钟前：ffmpeg 占用了一半处理器](docs/images/blackbox-zh.webp)

**AI 也能用它。** Orbitdeck 自带 MCP 服务。AI 可以查电脑为什么慢、长任务做完后给你留言、在画面里指出某个软件。它不能在你的终端里打字，也不能结束任何程序。

**终端能正经干活。** 标签页、真彩色、链接、中文和表情、一万行历史。按 <kbd>⌘E</kbd> 可以让终端占据大部分窗口。

## 两个 GitHub 账号比一比

[![两个 GitHub 账号变成并排的星系，下面比较星数、项目数和关注者](docs/images/versus-zh.webp)](https://will21133.github.io/orbitdeck/play/?github=torvalds&vs=gvanrossum&lang=zh)

两边用同一把尺子：星数一样多的项目，行星就一样大。打开[网页](https://will21133.github.io/orbitdeck/play/?lang=zh)，输入两个用户名，就能存成图片或复制链接。上图用的是公开数据，两位本人和 Orbitdeck 没有关系。

## 把星系放进你的 GitHub 主页

[![一个 GitHub 账号变成会动的星系](docs/images/card.webp)](https://will21133.github.io/orbitdeck/play/?github=will21133&lang=zh)

一张会动的图，放在主页的 README 里，每天自动更新。行星是你的项目，最大的那颗星最多，发光的最近更新过，飞船是最近的动态。点一下就能打开实时的星系。

打开[试玩页](https://will21133.github.io/orbitdeck/play/?lang=zh)，输入你的 GitHub 用户名，选好世界和配色，点 **放进我的 GitHub 主页**，跟着做两步就行。想自己动手的话：

1. 在和你账号同名的仓库里新建 `.github/workflows/orbitdeck.yml`：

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
          world: stars        # stars 星系，abyss 深海，city 夜城
          theme: perihelion   # perihelion、glacier、phosphor、redshift
          lang: zh            # en、zh
```

2. 在 README 里加上这一行，把 `NAME` 换成你的用户名：

```markdown
[![我的项目组成的星系](https://raw.githubusercontent.com/NAME/NAME/orbitdeck-card/orbitdeck.webp)](https://will21133.github.io/orbitdeck/play/?github=NAME)
```

它用你自己的账号在 GitHub 的机器上运行，只读公开信息，只写 `orbitdeck-card` 这一个分支。那个分支永远只有一次提交、两张图，不会让仓库越来越大。旁边的 `orbitdeck.png` 是不会动的版本。不想要了，删掉这个文件和分支就行。

## 和 eDEX-UI 对比

| | eDEX-UI | Orbitdeck |
|---|---|---|
| 状态 | 2021 年 10 月停更 | 新项目，0.1 版 |
| 技术 | Electron | Tauri，使用系统自带的网页组件 |
| 画面 | 一种布局，一个地球仪 | 三个世界，两种布局 |
| AI 助手 | 没有 | 认识 17 种，其中 4 种能看到每一步 |
| 回看过去 | 没有 | 最近 30 分钟 |
| 问电脑为什么慢 | 没有 | 有，用你自己的 AI 工具 |
| 联网 | 会查询你的 IP 和位置 | 自身不联网 |
| 触屏键盘、文件浏览器 | 有 | 没有 |

## 安装

在[发布页](https://github.com/will21133/orbitdeck/releases/latest)下载对应系统的文件。

- **macOS**：打开 `.dmg`，把 Orbitdeck 拖进“应用程序”。它没有经过苹果公证，第一次打开会被拦下：到“系统设置 → 隐私与安全性”点“仍要打开”。
- **Windows**：运行安装程序。如果 SmartScreen 提醒，点“更多信息 → 仍要运行”。
- **Linux**：`.deb` 或 `.AppImage`。

Mac 安装包同时支持苹果芯片和 Intel。Windows 和 Linux 都有 x64 和 ARM 两种。

## 连接 AI 工具

设置里点一下，就会复制适合你电脑的命令。Mac 上是：

```bash
claude mcp add --scope user orbitdeck -- "/Applications/Orbitdeck.app/Contents/MacOS/orbitdeck" mcp
```

| 工具 | 用途 |
|---|---|
| `computer_status` | 处理器、内存、温度、占用最多的软件、最近 30 分钟的异常 |
| `agents_status` | 哪些 AI 在做什么，避免两个做同一件事 |
| `tell_person` | 在你的屏幕上留言 |
| `point_at_app` | 标记某个软件并附一句说明 |
| `change_view` | 换世界、换配色、回看过去某一刻 |

## 快捷键

| | macOS | Windows、Linux |
|---|---|---|
| 放大画面或放大终端 | <kbd>⌘E</kbd> | <kbd>Ctrl Shift E</kbd> |
| 换一个世界 | <kbd>⌘⇧E</kbd> | <kbd>Ctrl Shift O</kbd> |
| 问电脑 | <kbd>⌘J</kbd> | <kbd>Ctrl Shift J</kbd> |
| 新建、关闭标签页 | <kbd>⌘T</kbd> <kbd>⌘W</kbd> | <kbd>Ctrl Shift T</kbd> <kbd>Ctrl Shift W</kbd> |
| 隐藏所有名称（截图用） | <kbd>⌘⇧H</kbd> | 在设置里 |

## 隐私

- Orbitdeck 自身从不联网，没有账号，没有统计。
- 从 AI 工具的日志里只取工具名、文件名和程序名，不取你或 AI 写的内容。
- “问电脑”只在你提问时，才用你自己的账号，把软件名称和占用数字发给你选的 AI 工具。
- 黑匣子只存在内存里，退出就没了。
- 给 AI 用的入口只对本机开放，而且只有能读取你个人文件夹的程序才能使用。

## 需要知道的

- 这是 0.1 版。Mac 版在一台 M1 Pro 上试过。Windows 和 Linux 版由自动流程编译和检查，还没有人长时间用过。
- 平时每秒 30 帧，用电池时或三分钟没人操作时 20 帧，在后台 12 帧，看不见时不画。可以改成 60 帧。电脑跟不上时，会自动降低清晰度保持流畅。
- 整个画面是一张图，由显卡绘制。在 M1 Pro 上全屏运行，程序本身约占一个处理器核心的四分之一。它不可能和普通终端一样省电；想更省，可以按 `⌘E` 放大终端，再打开“减少动画”。
- 有些电脑不提供温度或电池数据，对应的数字就不显示。
- AI 的每一步来自各家工具自己写的日志。如果厂商改了格式，要等下一版才能重新看到。

## 自己编译

需要 Node 22 和 [Rust](https://rustup.rs)。

```bash
npm install
npm run app          # 开发
npm run desktop      # 在 macOS 上生成安装包
npm test && (cd src-tauri && cargo test --lib)
```

`npm run dev` 会在浏览器里打开一台虚构电脑的画面，本页的图片就是这样来的。

## 许可证

GPL-3.0-or-later。字体：B612（为空客驾驶舱设计）和 JetBrains Mono，均为 SIL 开放字体许可证。
