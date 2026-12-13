<div align="center">

<img src="assets/branding/kelpad.svg" alt="Kelpad" width="128" height="128">

# Kelpad

**一个窗口管所有项目的轻量代码工作台。**

多标签终端 · 目录树 · 高亮看代码,切项目一下就换整套,终端进程一直在后台跑。<br>
给「主要在终端里写代码(比如用 Claude Code、Codex),偶尔要翻翻代码」的人做的:<br>
比 Windows 自带的终端多了目录和代码,又没有 IDE 那么重。

[![Release](https://img.shields.io/github/v/release/eternity4719/Kelpad?style=for-the-badge&color=10b981&label=最新版本)](https://github.com/eternity4719/Kelpad/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/eternity4719/Kelpad/total?style=for-the-badge&color=14b8a6&label=下载)](https://github.com/eternity4719/Kelpad/releases)
[![Stars](https://img.shields.io/github/stars/eternity4719/Kelpad?style=for-the-badge&color=22d3ee&label=Star)](https://github.com/eternity4719/Kelpad/stargazers)
<br>
![Windows](https://img.shields.io/badge/Windows_10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri_2-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square)

[**下载**](https://github.com/eternity4719/Kelpad/releases/latest) · [**功能**](#-功能) · [**快捷键**](#%EF%B8%8F-快捷键) · [**路线图**](#%EF%B8%8F-路线图) · [**从源码编译**](#-从源码编译) · [**反馈**](https://github.com/eternity4719/Kelpad/issues)

</div>

<br>

<p align="center">
  <img src="docs/screenshot.png" alt="Kelpad:左边项目列表和目录树,右上高亮看代码,右下多标签终端" width="96%">
  <br><sub>左上切项目,左下目录树;右上看代码,右下是真的 PowerShell,颜色、中文、交互程序都和原生终端一样。</sub>
</p>

## 🤔 为什么做它

| | 问题 |
|---|---|
| Windows 自带终端 | 只有终端,想看一眼代码得另开编辑器;多个项目就是一堆窗口 |
| VS Code / IDEA | 能干的事太多,开起来重;而用终端写代码时,大部分功能用不上 |
| 各种编辑器 | 一个窗口只能放一个项目,切项目就是切窗口;看个 diff 还要把终端拖来拖去 |

Kelpad 只做三件事,并且把它们放进**同一个窗口**:终端、目录、代码。项目在左边排成一列,点一下,目录树、打开的文件、终端整套换过去;
切走的项目终端照样在跑,切回来接着看输出。

## ✨ 功能

<table>
  <tr>
    <td width="50%" valign="top">

**📁 项目与目录**
- 左边一列项目,点一下整套切换,下次打开还在
- 每个项目记住自己打开的文件和展开的目录
- 目录树自动刷新:终端里新建、删除的文件几秒内就反映出来
- 状态栏显示当前 Git 分支,`git checkout` 之后跟着变

**📄 看代码**
- 30 多种语言高亮:Kotlin、Java、Rust、TypeScript、Python、Go、YAML、TOML、PowerShell……
- 行号、代码折叠、<kbd>Ctrl</kbd>+<kbd>F</kbd> 搜索、括号匹配
- 文件被外面改了(AI 写代码、切分支)自动重读,滚动位置不丢
- 认 UTF-8、带 BOM 的 UTF-16,以及 GBK(老 `.bat` 脚本不乱码)

</td>
    <td width="50%" valign="top">

**⌨️ 终端**
- 真终端:Windows ConPTY + xterm.js,256 色和真彩色、鼠标、全屏程序都正常
- 多标签,PowerShell / PowerShell 7 / 命令提示符 / Git Bash 随便开
- 切项目、切标签不会停掉进程
- 选中即可 <kbd>Ctrl</kbd>+<kbd>C</kbd> 复制,右键粘贴,和 Windows Terminal 一个习惯
- <kbd>Shift</kbd>+<kbd>Enter</kbd> 在 Claude Code 里是换行,不会直接发出去
- 程序设的标题显示在标签上(比如 Claude Code 当前在做的事)

**🪶 轻**
- 一个 exe,免安装,双击就用
- 用系统自带的 WebView2,不打包浏览器内核

</td>
  </tr>
</table>

## 🧩 它是怎么搭起来的

```mermaid
flowchart LR
    subgraph UI["界面(React + TypeScript)"]
        P["项目列表 / 目录树"]
        E["CodeMirror 6<br/>高亮看代码"]
        X["xterm.js<br/>终端画面"]
    end
    subgraph Core["后端(Rust + Tauri 2)"]
        F["文件读取<br/>认编码、判二进制"]
        T["伪终端<br/>portable-pty → ConPTY"]
        S["状态存档<br/>%APPDATA%"]
    end
    P <-->|"列目录"| F
    E <-->|"读文件 / 看修改时间"| F
    X <-->|"按键 ⇄ 输出(Channel 推流)"| T
    T --> SH[["PowerShell / cmd / Git Bash<br/>Claude Code、git、gradle……"]]
    UI -.->|"项目、打开的文件、面板尺寸"| S
```

- 终端是真的伪终端,不是模拟:程序以为自己就跑在 Windows Terminal 里,所以颜色、光标、Claude Code 的界面都原样显示。
- 后端只读项目文件,不写:Kelpad 不会改你的代码,写代码交给终端里的工具。

## 🚀 开始用

1. 在 [Releases](https://github.com/eternity4719/Kelpad/releases/latest) 下载 `Kelpad-<版本>-windows-x64.exe`。
2. 放到任意文件夹,双击运行,不用安装。
3. 点「添加项目文件夹」,选一个项目,下面的终端就已经开在项目目录里了。

> [!NOTE]
> 需要 Windows 10 或 11,以及微软的 WebView2 运行时。Windows 11 自带;Windows 10 装过新版 Edge 一般也有了,
> 打不开的话去 [WebView2 下载页](https://developer.microsoft.com/microsoft-edge/webview2/) 装「常青版」。

## ⌨️ 快捷键

| 快捷键 | 作用 |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> | 新开一个终端(默认类型) |
| <kbd>Ctrl</kbd> + <kbd>W</kbd> | 关闭当前看的文件(焦点不在终端时) |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | 在代码里搜索 |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | 终端里有选中文字时复制,没选中照常中断程序 |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> / 右键 | 粘贴(右键在有选中时是复制) |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | 发换行符:Claude Code 里换行,shell 里等同回车 |
| 鼠标中键点标签 | 关闭这个标签 |

## 🗺️ 路线图

- [x] **v0.1** 项目列表、目录树、高亮看代码、多标签终端
- [ ] **v0.2** Git 面板:改动列表、暂存提交推送、提交历史图;diff 和提交详情**弹窗显示**,看完 <kbd>Esc</kbd> 关掉,不用挪终端
- [ ] **v0.3** 语言服务:接 kotlin-lsp、typescript-language-server 等,代码里标出报错
- [ ] 之后:快速打开文件(<kbd>Ctrl</kbd>+<kbd>P</kbd>)、全项目搜索、终端分屏

## 🛠 从源码编译

需要 [Rust](https://rustup.rs/)(stable)和 Node.js 22 以上。

```powershell
git clone https://github.com/eternity4719/Kelpad.git
cd Kelpad\app
npm install
npx tauri dev                 # 开发模式,改了界面自动刷新
npx tauri build --no-bundle   # 出发布版:app\src-tauri\target\release\Kelpad.exe
```

<details>
<summary><b>目录结构</b></summary>

```
app/
├─ src/                    界面
│  ├─ App.tsx              整体布局、项目切换、快捷键
│  ├─ components/          项目列表、目录树、代码查看、终端、状态栏……
│  └─ lib/                 后端接口、语言高亮表、编辑器配色、状态存档
└─ src-tauri/src/          后端
   ├─ pty.rs               伪终端:开 shell、收发数据、改尺寸、结束进程
   ├─ files.rs             列目录、读文件(认编码)、读 Git 分支
   └─ store.rs             界面状态存档
```

</details>

## 📦 发版

改 `app/src-tauri/tauri.conf.json` 里的版本号推到 `main`,GitHub Actions 自动编 Windows 程序、打标签、发布 Release,
发布说明取 `.github/release-notes/v<版本号>.md`。所有下载文件都由 Actions 从对应版本的源码构建,附带 `SHA256SUMS.txt`。

## 📄 许可

[GPL-3.0](LICENSE)
