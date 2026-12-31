<div align="center">

**简体中文** · [English](README.en.md)

<img src="assets/branding/kelpad.svg" alt="Kelpad" width="128" height="128">

# Kelpad

**一个窗口管所有项目的轻量代码工作台。**

多标签终端 · 目录树 · 高亮看代码 · Git 面板 · HTML 预览,切项目一下就换整套,终端进程一直在后台跑。<br>
给「主要在终端里写代码(比如用 Claude Code、Codex),偶尔要翻翻代码、看看改了什么」的人做的:<br>
比 Windows 自带的终端多了目录、代码和 Git,又没有 IDE 那么重。<br>
Windows 上是一个免安装的 exe,macOS 上是一个 dmg;放到服务器上用 Docker 跑,浏览器打开就是同一套界面。

[![Release](https://img.shields.io/github/v/release/eternity4719/Kelpad?style=for-the-badge&color=10b981&label=最新版本)](https://github.com/eternity4719/Kelpad/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/eternity4719/Kelpad/total?style=for-the-badge&color=14b8a6&label=下载)](https://github.com/eternity4719/Kelpad/releases)
[![Stars](https://img.shields.io/github/stars/eternity4719/Kelpad?style=for-the-badge&color=22d3ee&label=Star)](https://github.com/eternity4719/Kelpad/stargazers)
<br>
![Windows](https://img.shields.io/badge/Windows_10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS_11+-000000?style=flat-square&logo=apple&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-网页版-2496ED?style=flat-square&logo=docker&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri_2-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square)

[**下载**](https://github.com/eternity4719/Kelpad/releases/latest) · [**功能**](#-功能) · [**网页版**](#-网页版docker) · [**快捷键**](#%EF%B8%8F-快捷键) · [**设置**](#%EF%B8%8F-设置) · [**从源码编译**](#-从源码编译) · [**反馈**](https://github.com/eternity4719/Kelpad/issues)

</div>

<br>

<p align="center">
  <img src="docs/screenshot.png" alt="Kelpad:左边项目和目录树,中间分屏终端,右边 Git 面板" width="96%">
  <br><sub>左边切项目、翻目录(改过的文件标了颜色);中间是占满的真终端(这里左右分屏);右边 Git 面板:改动、提交、分支线历史。</sub>
</p>

## 🤔 为什么做它

| | 问题 |
|---|---|
| Windows 自带终端 | 只有终端,想看一眼代码、看看改了什么得另开软件;多个项目就是一堆窗口 |
| VS Code / IDEA | 能干的事太多,开起来重;而用终端写代码时,大部分功能用不上 |
| 各种编辑器 | 一个窗口只能放一个项目,切项目就是切窗口;看个 diff 要把面板拖来拖去,看完还得拖回去 |

Kelpad 把终端、目录、代码、Git 放进**同一个窗口**,而且**主界面的布局永远不动**:中间就是终端,
看代码、diff、提交详情、搜索结果这些看一眼就走的东西都在弹窗里,看完按 <kbd>Esc</kbd>,回来终端还是原样。

## ✨ 功能

<table>
  <tr>
    <td width="50%" valign="top">

**📁 项目与目录**
- 左边一列项目,点一下整套切换:目录树、打开的文件、终端全换过去
- 切走的项目终端照样在跑,切回来接着看输出
- 目录树几秒刷新一次:终端里新建的文件自动冒出来
- 改过的文件按 Git 状态上色,有报错的文件名标红
- 右键文件或文件夹:复制路径 / 相对路径、在资源管理器中显示、在这里开一个终端
- 把文件夹拖进窗口就加成项目(拖文件进来直接打开),项目列表按住拖动排序
- 不想全挤在一个窗口也行:<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd> 开新窗口,每个窗口管自己那组项目;
  项目右键「移到新窗口」,终端跟着搬过去,里面跑着的程序(比如 cc)不中断。关掉程序再打开,几个窗口原样回来
- 资源管理器里右键文件夹「用 Kelpad 打开」(设置里开);已经开着就交给开着这个项目的窗口,不会多开一个程序
- <kbd>Ctrl</kbd>+<kbd>P</kbd> 按文件名模糊查找,<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> 全项目搜索(遵守 `.gitignore`,支持正则)

**📄 看代码**
- 点目录树里的文件(或 <kbd>Ctrl</kbd>+<kbd>P</kbd>、搜索结果)弹出代码窗,顶上标签可以同时开几个文件;
  <kbd>Esc</kbd> 收起,再打开上次那几个文件和滚动位置都还在
- Markdown 文件(README 之类)默认显示排版好的预览:标题、表格、图片、代码块像 GitHub 上那样,一键切回源码
- HTML 文件直接当网页预览,项目文件夹就是网站根目录,和 GitHub Pages 一样:
  `css/a.css`、`../img/b.png`、`/js/c.js` 这些路径都能找到,脚本照常跑(双击用浏览器打开时这些常常加载不出来);
  文件改了自动刷新,也能一键在浏览器里打开
- 图片直接显示(png、jpg、svg……),点一下在「放得下」和「原始大小」之间切
- 30 多种语言高亮:Kotlin、Java、Rust、TypeScript、Python、Go、YAML、TOML、PowerShell……
- 行号、折叠、<kbd>Ctrl</kbd>+<kbd>F</kbd> 搜索
- 跳到定义:右键选「跳到定义」,或者 <kbd>Ctrl</kbd>+点击、<kbd>F12</kbd>;同名的有几处就列出来选,<kbd>Alt</kbd>+<kbd>←</kbd> 返回。
  不用装语言服务、不占后台:点的时候按名字现找,支持 Kotlin、Java、TypeScript、Rust、Go、Python、C / C++、C# 等;依赖库里的找不到,会改成全项目搜索这个名字
- 文件被外面改了(AI 写代码、切分支)自动重读,滚动位置不丢
- 认 UTF-8、UTF-16 和 GBK(老 `.bat` 脚本不乱码)

</td>
    <td width="50%" valign="top">

**🌿 Git**
- 右边 Git 面板:改动列表、暂存 / 取消暂存 / 撤销、写提交信息 <kbd>Ctrl</kbd>+<kbd>Enter</kbd> 提交
- 没暂存时一键「提交全部改动」
- 点改动的文件弹出对比:左右并排或上下内联,没变的大段自动折起来,能直接暂存或撤销
- 提交历史带分支线,点一条弹出那次提交:改了哪些文件、每个文件改了什么
- 拉取(只快进)、推送(从不强推)、切分支、新建分支
- 看远端地址:复制,或者直接在浏览器打开仓库网页;地址里的账号密码、令牌自动隐藏
- 全部调本机 `git` 命令,钩子、凭据、配置和命令行完全一致

**⌨️ 终端**
- 真终端:ConPTY + xterm.js,真彩色、鼠标、全屏程序都正常;和 Windows Terminal 一样自带新版 ConPTY,
  Win10 系统自带的旧版会把灰色的「暗淡」字(PowerShell 的补全预测、Claude Code 的提示)变成白的
- 多标签,还能左右分屏;PowerShell / PowerShell 7 / 命令提示符 / Git Bash 随便开
- 终端里 <kbd>Ctrl</kbd>+<kbd>F</kbd> 在输出里找字
- 选中即可 <kbd>Ctrl</kbd>+<kbd>C</kbd> 复制,右键粘贴,和 Windows Terminal 一个习惯
- <kbd>Shift</kbd>+<kbd>Enter</kbd> 在 Claude Code 里是换行,不会直接发出去

**🍃 轻**
- 一个 exe,免安装;用系统自带的 WebView2,不打包浏览器内核
- 记住窗口大小、位置和是否最大化
- 13 套配色主题(深色、浅色都有,含 JetBrains IDE 的 Dark 和 Islands Dark),和 Zed 一样上下键挑、实时预览;还能在 settings.json 里自己加
- 界面、代码、终端的字体字号各自能调
- 界面支持简体中文和 English,默认跟随系统,设置里随时切换

</td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/code.png" alt="点文件弹出的代码窗"></td>
    <td width="50%"><img src="docs/diff.png" alt="点改动的文件弹出的对比窗"></td>
  </tr>
  <tr>
    <td align="center"><sub>代码窗:顶上标签同时开几个文件,Esc 收起,终端原样在后面</sub></td>
    <td align="center"><sub>改动对比:左右并排、没变的折起来,右上角直接暂存或撤销</sub></td>
  </tr>
</table>

## 🧩 它是怎么搭起来的

```mermaid
flowchart LR
    subgraph UI["界面(React + TypeScript)"]
        P["项目 / 目录树<br/>快速打开、搜索"]
        E["CodeMirror 6<br/>高亮、diff"]
        X["xterm.js<br/>终端画面"]
        G["Git 面板"]
    end
    subgraph Core["后端(Rust + Tauri 2)"]
        F["文件<br/>认编码、按 .gitignore 遍历"]
        T["伪终端<br/>portable-pty → ConPTY"]
        GI["git 命令"]
    end
    P <--> F
    E <--> F
    X <-->|"按键 ⇄ 输出"| T
    G <--> GI
    T --> SH[["PowerShell / cmd / Git Bash<br/>Claude Code、gradle……"]]
    GI --> GIT[["git.exe"]]
```

- 终端是真的伪终端:程序以为自己就跑在 Windows Terminal 里,颜色、光标、Claude Code 的界面都原样显示。
- Kelpad 不改你的代码文件:看代码是只读的,写代码交给终端里的工具;Git 面板只做暂存、提交这些 git 本身的操作。

## 🚀 开始用

1. 在 [Releases](https://github.com/eternity4719/Kelpad/releases/latest) 下载(要在服务器上用看下一节的网页版):
   - Windows:`Kelpad-<版本>-windows-x64.exe`,放到任意文件夹,双击运行,不用安装。
   - macOS:`Kelpad-<版本>-macos-universal.dmg`(Apple 芯片和 Intel 都能用),打开后把 Kelpad 拖进「应用程序」。
2. 点「添加项目文件夹」选一个项目,下面的终端就已经开在项目目录里了。

> [!NOTE]
> Windows 需要 10 或 11,以及微软的 WebView2 运行时。Windows 11 自带;Windows 10 装过新版 Edge 一般也有了,
> 打不开的话去 [WebView2 下载页](https://developer.microsoft.com/microsoft-edge/webview2/) 装「常青版」。

> [!IMPORTANT]
> macOS 版没有经过 Apple 公证(要付费的开发者账号),第一次打开会被系统拦下,提示「无法验证开发者」或「Apple 无法检查其是否包含恶意软件」。
> 点「完成」关掉提示,到「系统设置 → 隐私与安全性」,在下面找到 Kelpad 那一行点「仍要打开」,以后就能正常双击了。
> 嫌麻烦也可以在终端里跑一次 `xattr -cr /Applications/Kelpad.app`。macOS 版需要 11 或更新的系统,快捷键里的 <kbd>Ctrl</kbd> 都换成 <kbd>Cmd</kbd>。

## 🌐 网页版(Docker)

同一套界面和功能,跑在 Linux 服务器(或 NAS、云主机)上,用浏览器打开:终端开在服务器上,代码在服务器上,
出门用笔记本、平板也能接着干活。镜像支持 x64 和 arm64。

```bash
docker run -d --name kelpad --restart unless-stopped \
  -p 8080:8080 -p 8081:8081 \
  -v ./kelpad-data:/data \
  -v ~/code:/workspace \
  -e KELPAD_PASSWORD='至少8位的密码' \
  ghcr.io/eternity4719/kelpad
```

打开 `http://服务器地址:8080`,输密码登录,点「添加项目文件夹」从 `/workspace` 里挑一个。

| 设置 | 说明 |
|---|---|
| `KELPAD_PASSWORD` | **必填**,至少 8 位。网页版能开终端、跑任意命令,没设密码不启动 |
| `-p 8080:8080` | 界面 |
| `-p 8081:8081` | HTML 预览(单独一个端口,预览页里的脚本碰不到 Kelpad);不用 HTML 预览可以不映射 |
| `/workspace` | 项目放这里;文件夹选择框从这里开始 |
| `/data` | 设置、项目列表这些存档 |

- 镜像里带了 `git`、`ssh`、`curl` 和 Node.js 22:终端里直接 `npm i -g @anthropic-ai/claude-code` 就能用 Claude Code,
  `npm i -g typescript-language-server typescript` 就有 TypeScript 报错提示。
- 每个浏览器页面有自己的终端,关掉页面或刷新,它开的终端随之结束。
- 只有桌面才有的功能(资源管理器、右键菜单、拖文件进窗口)网页版里不显示。

> [!WARNING]
> 登录后就能在服务器上执行任意命令,等同于 SSH。放到公网的话前面加一层 HTTPS(Caddy、Nginx 反向代理),
> 密码设得长一点;只在家里或内网用更省心。

## 🤖 让 AI 操作 Kelpad(MCP)

Kelpad 自带一个 MCP 服务,接上以后 Claude Code 这些 AI 能:打开项目、在项目里开终端跑命令、读任意终端的屏幕、
往**它自己开的**终端里输入、把文件在代码窗里弹给你看。

最顺手的用法:**把任务交给另一个项目里独立的 cc**。在 A 项目里跟 cc 说「去 B 项目把某某改了」,
它会在 Kelpad 里给 B 开一个终端、启动 `claude`、把任务发过去,再隔一会儿读屏幕看做完没有。
B 那边的 cc 只读 B 自己的 `CLAUDE.md` / `AGENTS.md`,A 这边的上下文一点不带过去,比开子会话省 token;
你也能随时切到 B 的终端标签看它在干什么、插话。

接入:设置 → AI 接入(MCP)→「复制接入命令」,到终端里粘贴执行一次(`claude mcp add --transport http ...`,带口令),之后一直能用。

- 桌面版只听本机 `127.0.0.1:7717`(端口可在 `settings.json` 里用 `mcpPort` 改),网页版在自己地址的 `/mcp` 下;都要带口令。
- 读屏幕读的是终端画出来的内容,cc、vim 这类全屏程序也和你看到的一样。
- AI 只能往自己开的终端里输入、只能关自己开的;你开的终端它只能读。
- AI 能给终端标签标状态(进行中 / 完成 / 出错 + 一句话):标签和项目名后面出现小圆点,状态栏汇总,点一下跳到有结果的那个。
  每个终端的环境变量里有它自己的编号 `KELPAD_TERMINAL_ID`,在 Kelpad 终端里跑的 cc 做完活可以自己标「完成」。

## ⌨️ 快捷键

macOS 版把下面的 <kbd>Ctrl</kbd> 都换成 <kbd>Cmd</kbd>,<kbd>Ctrl</kbd> 留给终端(<kbd>Ctrl</kbd> + <kbd>C</kbd> 始终是中断程序,复制粘贴用 <kbd>Cmd</kbd> + <kbd>C</kbd> / <kbd>V</kbd>)。
网页版不管在什么电脑的浏览器里都用 <kbd>Ctrl</kbd>:<kbd>Cmd</kbd> + <kbd>T</kbd> / <kbd>W</kbd> 是浏览器自己的,网页拦不住。

| 快捷键 | 作用 |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>P</kbd> | 按文件名快速打开 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | 全项目搜索 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> | 打开 / 收起 Git 面板 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> | 新开一个终端 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | 新窗口(桌面版) |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | 设置(主题、语言、字体、字号) |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> 再 <kbd>Ctrl</kbd> + <kbd>T</kbd> | 选主题(上下键预览) |
| <kbd>Ctrl</kbd> + <kbd>W</kbd> | 代码窗里:关闭当前文件(代码窗没开时留给终端) |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | 在代码里搜索;焦点在终端时在终端输出里找 |
| <kbd>Ctrl</kbd> + 点击 / <kbd>F12</kbd> | 在代码里:跳到定义 |
| <kbd>Alt</kbd> + <kbd>←</kbd> | 在代码里:跳过之后返回上一处 |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | 在提交信息框里:提交 |
| <kbd>Esc</kbd> | 关掉弹窗 |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | 终端里有选中文字时复制,没选中照常中断程序 |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> / 右键 | 粘贴(右键在有选中时是复制) |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | 发换行符:Claude Code 里换行,shell 里等同回车 |
| 鼠标中键点标签 | 关闭这个标签 |

## ⚙️ 设置

状态栏最右边的齿轮(或 <kbd>Ctrl</kbd>+<kbd>,</kbd>)打开设置:**配色主题**、**界面语言(简体中文 / English / 跟随系统)**,
以及**界面文字、代码窗、终端三处的字体、字号和粗细**,
字体框会提示本机装了的字体,改了立刻生效、自动保存。界面字号会把整个界面一起放大缩小,不会挤。
界面、代码窗、终端默认都用自带的 JetBrains Mono,中文落到微软雅黑(Mac 上是苹方);终端字边默认灰度抗锯齿,设置里能换回 ClearType 彩色。
换字体时别选自带中文的等宽字体(Maple Mono CN、更纱黑体这类):它们的中文在小字号下没对齐像素,看着发糊。

主题和 Zed 一样挑:<kbd>Ctrl</kbd>+<kbd>K</kbd> 再按 <kbd>Ctrl</kbd>+<kbd>T</kbd>(或设置里点主题),上下键挑到哪个整个界面就先换成哪个,
回车定下来,<kbd>Esc</kbd> 换回原来的。自带 Kelpad Dark、JetBrains IDE 的 Dark 和 Islands Dark、One Dark / Light、Ayu Dark / Light、Gruvbox Dark / Light、
Solarized Dark / Light、Rosé Pine / Dawn,界面、代码高亮、终端颜色一起换。也能在 `settings.json` 里自己加(见下面)。

**文件打开方式**:默认弹窗(看完 <kbd>Esc</kbd> 回到终端);也可以选「和终端同一排标签」,打开的文件排在终端标签后面,
点哪个中间显示哪个,<kbd>Ctrl</kbd>+<kbd>W</kbd> 关当前文件。

不常改的在 `settings.json` 里手写(设置弹窗里有按钮用记事本打开),保存即生效:

```jsonc
{
  // 远端地址含 match 的仓库,推送/拉取/抓取时给 git 加上这些参数(比如换凭据助手、不走代理)
  "gitRemoteArgs": [
    { "match": "git.example.com", "args": ["-c", "http.proxy="] }
  ],
  // 自定义状态栏(和 Claude Code 的 statusLine 一样):每隔几秒在当前项目目录跑这条命令,
  // 输出的第一行显示在底部状态栏,可以带颜色(ANSI 转义码);标准输入给 {"project": {"name", "path"}, "file": 当前文件}
  "statusLine": { "command": "node D:/tools/kelpad-status.js", "intervalSeconds": 5 },
  // 自己加的主题:以 base(自带主题的 id,如 kelpad-dark、islands-dark、one-light)为底,写了哪个颜色换哪个,颜色写 #rrggbb。
  // 界面:bg 终端和代码底色、side 侧栏、hover / active 悬停和选中、elev 弹窗、border 边框、fg / dim / faint / strong 文字、accent 主题色、selection 选中文字;
  // red green yellow blue magenta cyan orange comment 既是终端的 16 色,也是代码高亮的默认来源;
  // syntax 单独改高亮:keyword string number comment func type prop tag attr op constant meta。
  // 保存后重新打开主题选择(Ctrl+K Ctrl+T)就有
  "themes": [
    { "id": "my-dark", "name": "My Dark", "base": "islands-dark", "palette": { "accent": "#ff9900" }, "syntax": { "keyword": "#cc7832" } }
  ]
}
```

## 🛠 从源码编译

需要 [Rust](https://rustup.rs/)(stable)和 Node.js 22 以上。

```powershell
git clone https://github.com/eternity4719/Kelpad.git
cd Kelpad\app
npm install
npx tauri dev                 # 开发模式,改了界面自动刷新
npx tauri build --no-bundle   # 出发布版:target\release\Kelpad.exe
```

macOS 上 `npx tauri build` 出 `.app` 和 `.dmg`(在 `target/release/bundle/` 下),要先装 Xcode 命令行工具(`xcode-select --install`)。

网页版:先在 `app` 里 `npm run build`(界面会编进程序),再在仓库根目录 `cargo build --release -p kelpad-server`,
`KELPAD_PASSWORD=... target/release/kelpad-server` 跑起来。

<details>
<summary><b>目录结构</b></summary>

```
core/src/                  内核(桌面版和网页版共用,Windows、macOS、Linux 都能编)
├─ commands.rs             界面调后端的命令总表
├─ pty.rs                  伪终端
├─ git.rs                  Git 操作
├─ files.rs                列目录、读文件、文件列表、全项目搜索
├─ definitions.rs          跳到定义(按各语言的定义写法现找)
├─ preview.rs              HTML 预览的小服务(项目文件夹当网站根目录)
├─ proc.rs                 起子进程(不弹黑框、结束时连子进程一起收)
├─ settings.rs             settings.json、本机字体列表
├─ i18n.rs                 后端提示文字的语言
└─ store.rs                界面状态存档
server/src/                网页版:HTTP 接口、WebSocket(终端和事件)、登录
app/
├─ src/                    界面(两个版本同一套)
│  ├─ App.tsx              整体布局、项目切换、弹窗、快捷键
│  ├─ components/          项目列表、目录树、代码查看、终端、状态栏、弹窗……
│  │  └─ git/              Git 面板、diff、提交详情、分支、远端
│  ├─ hooks/               Git 状态、终端标签、MCP、自定义状态栏、提示
│  └─ lib/                 ipc.ts(桌面 / 网页的分界)、后端接口、语言高亮表、编辑器配色、分支线算法、多语言
└─ src-tauri/src/          桌面版:把内核接到 Tauri 上,加资源管理器、右键菜单这些 Windows 才有的,macOS 的菜单栏(macos.rs)
```

</details>

## 📦 发版

改 `app/src-tauri/tauri.conf.json` 里的版本号推到 `main`,GitHub Actions 自动编 Windows 程序、macOS dmg 和网页版(Linux x64 / arm64 程序、
Docker 镜像 `ghcr.io/eternity4719/kelpad`)、打标签、发布 Release,
发布说明取 `.github/release-notes/v<版本号>.md`。所有下载文件都由 Actions 从对应版本的源码构建,附带 `SHA256SUMS.txt`。

## 📄 许可

[GPL-3.0](LICENSE)

桌面版自带的 `conpty.dll`、`OpenConsole.exe` 来自微软的 [Windows Terminal](https://github.com/microsoft/terminal)(MIT),
见 [app/src-tauri/conpty](app/src-tauri/conpty)。
默认字体 [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono)(SIL OFL 1.1)打包在界面里。
