<div align="center">

[简体中文](README.md) · **English**

<img src="assets/branding/kelpad.svg" alt="Kelpad" width="128" height="128">

# Kelpad

**A lightweight code workbench that keeps all your projects in one window.**

Tabbed terminals · file tree · code viewer · Git panel · HTML preview. Switch projects and everything switches with them, while every terminal keeps running in the background.<br>
Made for people who mostly write code in a terminal (with Claude Code, Codex and the like) and only now and then need to look at a file or check what changed:<br>
more than the bare Windows terminal, much less than a full IDE.<br>
On Windows it's a single portable exe, on macOS a dmg; on a server it runs in Docker and you get the same interface in your browser.

[![Release](https://img.shields.io/github/v/release/eternity4719/Kelpad?style=for-the-badge&color=10b981&label=release)](https://github.com/eternity4719/Kelpad/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/eternity4719/Kelpad/total?style=for-the-badge&color=14b8a6&label=downloads)](https://github.com/eternity4719/Kelpad/releases)
[![Stars](https://img.shields.io/github/stars/eternity4719/Kelpad?style=for-the-badge&color=22d3ee&label=stars)](https://github.com/eternity4719/Kelpad/stargazers)
<br>
![Windows](https://img.shields.io/badge/Windows_10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS_11+-000000?style=flat-square&logo=apple&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-web_version-2496ED?style=flat-square&logo=docker&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri_2-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square)

[**Download**](https://github.com/eternity4719/Kelpad/releases/latest) · [**Features**](#-features) · [**Web version**](#-web-version-docker) · [**Shortcuts**](#%EF%B8%8F-keyboard-shortcuts) · [**Settings**](#%EF%B8%8F-settings) · [**Build from source**](#-build-from-source) · [**Feedback**](https://github.com/eternity4719/Kelpad/issues)

</div>

<br>

<p align="center">
  <img src="docs/screenshot.png" alt="Kelpad: projects and file tree on the left, split terminals in the middle, Git panel on the right" width="96%">
  <br><sub>Switch projects and browse files on the left (changed files are colored); a real terminal fills the middle (split here); the Git panel on the right shows changes, commits and the branch graph.</sub>
</p>

## 🤔 Why

| | The problem |
|---|---|
| The Windows terminal | Only a terminal: to glance at code or see what changed you open another app, and several projects means a pile of windows |
| VS Code / IntelliJ | They do far more than you need and feel heavy; when you code in a terminal most of it goes unused |
| Most editors | One project per window, so switching projects means switching windows; looking at a diff means dragging panels around and back |

Kelpad puts the terminal, files, code and Git in **one window**, and **the main layout never moves**: the terminal sits in the middle,
and everything you only glance at (code, diffs, commit details, search results) opens in a popup. Press <kbd>Esc</kbd> and your terminal is exactly as you left it.

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">

**📁 Projects and files**
- A list of projects on the left; one click switches the file tree, open files and terminals
- Terminals of other projects keep running; switch back and the output is still there
- The file tree refreshes every few seconds, so files created from the terminal show up on their own
- Changed files are colored by Git status, files with errors turn red
- Right-click a file or folder: copy its path or relative path, reveal it in File Explorer, open a terminal there
- Drop a folder on the window to add it as a project (drop a file to open it); drag projects to reorder them
- Prefer separate windows? <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd> opens a new one, each window with its own projects;
  right-click a project → "Move to New Window" and its terminals come along, programs inside (like Claude Code) keep running.
  Quit and reopen, and all windows come back
- "Open with Kelpad" on folders in File Explorer (enable it in Settings); an already open Kelpad hands it to the window that has that project
- <kbd>Ctrl</kbd>+<kbd>P</kbd> fuzzy file finder, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> project-wide search (respects `.gitignore`, supports regex)

**📄 Viewing code**
- Click a file in the tree (or use <kbd>Ctrl</kbd>+<kbd>P</kbd> or a search result) to open the code popup; tabs at the top hold several files.
  <kbd>Esc</kbd> hides it, and next time the same files and scroll positions are still there
- Markdown files (READMEs and such) open as a rendered preview, with headings, tables, images and code blocks like on GitHub; one click switches to the source
- HTML files open as a live web page with the project folder as the site root, just like GitHub Pages:
  `css/a.css`, `../img/b.png` and `/js/c.js` all resolve and scripts run (opening the file straight in a browser often breaks these);
  the preview reloads when the file changes and can be opened in your browser with one click
- Images (png, jpg, svg…) are shown as images; click to switch between fit and actual size
- Highlighting for 30+ languages: Kotlin, Java, Rust, TypeScript, Python, Go, YAML, TOML, PowerShell…
- Line numbers, folding, <kbd>Ctrl</kbd>+<kbd>F</kbd> search
- Go to definition: right-click → "Go to definition", or <kbd>Ctrl</kbd>+click, or <kbd>F12</kbd>; if several share the name you pick from a list, and <kbd>Alt</kbd>+<kbd>←</kbd> goes back.
  No language server and nothing in the background: it looks the name up when you click. Works for Kotlin, Java, TypeScript, Rust, Go, Python, C / C++, C# and more; names from libraries fall back to a project search
- Files changed outside (by an AI tool or a branch switch) reload automatically without losing the scroll position
- Reads UTF-8, UTF-16 and GBK

</td>
    <td width="50%" valign="top">

**🌿 Git**
- Git panel on the right: changes, stage / unstage / discard, write a message and <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to commit
- Nothing staged? One click commits all changes
- Click a changed file for a diff popup: side by side or inline, unchanged stretches folded, stage or discard right there
- Commit history with a branch graph; click a commit to see which files it changed and how
- Pull (fast-forward only), push (never forced), switch and create branches
- See remote URLs, copy them or open the repository page in a browser; credentials in URLs are hidden
- Everything runs your local `git`, so hooks, credentials and config behave exactly as on the command line

**⌨️ Terminal**
- A real terminal: ConPTY + xterm.js, true color, mouse and full-screen programs all work; like Windows Terminal it ships a newer ConPTY,
  because the one built into Windows 10 turns dim gray text (PowerShell's inline predictions, Claude Code's hints) plain white
- Tabs and side-by-side split; PowerShell / PowerShell 7 / Command Prompt / Git Bash
- <kbd>Ctrl</kbd>+<kbd>F</kbd> in a terminal searches its output
- Select and <kbd>Ctrl</kbd>+<kbd>C</kbd> to copy, right-click to paste, the same habits as Windows Terminal
- <kbd>Shift</kbd>+<kbd>Enter</kbd> inserts a newline in Claude Code instead of sending

**🍃 Lightweight**
- A single exe, no installer; uses the system WebView2 instead of bundling a browser
- Remembers the window size, position and maximized state
- 13 color themes, dark and light (including Dark and Islands Dark from JetBrains IDEs), picked with live preview just like in Zed; add your own in settings.json
- Separate font, size and weight settings for the interface, code and terminal
- Interface in English or Simplified Chinese, following the system language by default

</td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/code.png" alt="The code popup"></td>
    <td width="50%"><img src="docs/diff.png" alt="The diff popup"></td>
  </tr>
  <tr>
    <td align="center"><sub>Code popup: several files in tabs, <kbd>Esc</kbd> hides it and the terminal is right behind</sub></td>
    <td align="center"><sub>Diff popup: side by side, unchanged parts folded, stage or discard from the top right</sub></td>
  </tr>
</table>

<sub>Screenshots show the Chinese interface; switch to English in Settings.</sub>

## 🧩 How it's built

```mermaid
flowchart LR
    subgraph UI["Interface (React + TypeScript)"]
        P["Projects / file tree<br/>quick open, search"]
        E["CodeMirror 6<br/>highlighting, diffs"]
        X["xterm.js<br/>terminal rendering"]
        G["Git panel"]
    end
    subgraph Core["Backend (Rust + Tauri 2)"]
        F["Files<br/>encodings, .gitignore-aware walking"]
        T["Pseudo-terminal<br/>portable-pty → ConPTY"]
        GI["git commands"]
    end
    P <--> F
    E <--> F
    X <-->|"keys ⇄ output"| T
    G <--> GI
    T --> SH[["PowerShell / cmd / Git Bash<br/>Claude Code, gradle…"]]
    GI --> GIT[["git.exe"]]
```

- The terminal is a real pseudo-terminal: programs think they run in Windows Terminal, so colors, cursors and the Claude Code interface look exactly right.
- Kelpad never edits your code: the viewer is read-only and editing is left to the tools in your terminal; the Git panel only does Git's own operations such as staging and committing.

## 🚀 Getting started

1. Download from [Releases](https://github.com/eternity4719/Kelpad/releases/latest) (for a server, see the web version below):
   - Windows: `Kelpad-<version>-windows-x64.exe`. Put it in any folder and double-click it. No installation needed.
   - macOS: `Kelpad-<version>-macos-universal.dmg` (Apple silicon and Intel). Open it and drag Kelpad into Applications.
2. Click "Add project folder" and pick a project. The terminal below already opens in that folder.

> [!NOTE]
> On Windows, Kelpad needs Windows 10 or 11 and Microsoft's WebView2 runtime. Windows 11 ships with it, and Windows 10 usually has it if a recent Edge is installed.
> If Kelpad doesn't start, install the "Evergreen" runtime from the [WebView2 download page](https://developer.microsoft.com/microsoft-edge/webview2/).

> [!IMPORTANT]
> The macOS build is not notarized by Apple (that takes a paid developer account), so macOS blocks it the first time you open it
> ("cannot verify the developer" or "Apple could not verify it is free of malware"). Click Done, go to System Settings → Privacy & Security,
> find Kelpad near the bottom and click "Open Anyway"; after that it opens normally. Or run `xattr -cr /Applications/Kelpad.app` once in a terminal.
> The macOS build needs macOS 11 or later, and every <kbd>Ctrl</kbd> shortcut becomes <kbd>Cmd</kbd>.

## 🌐 Web version (Docker)

The same interface and features, running on a Linux server (or a NAS, or a cloud VM) and used from a browser: the terminals
and the code live on the server, so you can pick up where you left off from a laptop or a tablet. Images are built for x64 and arm64.

```bash
docker run -d --name kelpad --restart unless-stopped \
  -p 8080:8080 -p 8081:8081 \
  -v ./kelpad-data:/data \
  -v ~/code:/workspace \
  -e KELPAD_PASSWORD='at least 8 characters' \
  ghcr.io/eternity4719/kelpad
```

Open `http://your-server:8080`, sign in, and click "Add project folder" to pick a folder under `/workspace`.

| Setting | Meaning |
|---|---|
| `KELPAD_PASSWORD` | **Required**, at least 8 characters. The web version can run any command in its terminals, so it refuses to start without one |
| `-p 8080:8080` | The interface |
| `-p 8081:8081` | HTML preview (a separate port, so scripts in previewed pages can't reach Kelpad); skip it if you don't preview HTML |
| `/workspace` | Put your projects here; the folder picker starts here |
| `/data` | Settings, the project list and other saved state |

- The image includes `git`, `ssh`, `curl` and Node.js 22: run `npm i -g @anthropic-ai/claude-code` in a terminal to use Claude Code,
  or `npm i -g typescript-language-server typescript` for TypeScript diagnostics.
- Each browser page has its own terminals; closing or reloading the page ends them.
- Desktop-only features (File Explorer, the context menu, dropping files on the window) are hidden in the web version.

> [!WARNING]
> Signing in means running arbitrary commands on the server, just like SSH. If you expose it to the internet, put HTTPS in front
> (a Caddy or Nginx reverse proxy) and use a long password; keeping it on your home or office network is simpler.

## 🤖 Let AI drive Kelpad (MCP)

Kelpad has a built-in MCP server. Once connected, Claude Code and other AI tools can open projects, open terminals in them and run commands,
read the screen of any terminal, type into **terminals they opened themselves**, and pop a file open in the code popup for you.

The handiest use: **hand a task to an independent Claude Code in another project**. Tell cc in project A to "go fix X in project B";
it opens a terminal for B in Kelpad, starts `claude`, sends the task and checks the screen now and then until it's done.
The cc in B only reads B's own `CLAUDE.md` / `AGENTS.md` and none of A's context, which saves tokens compared with a sub-agent,
and you can switch to B's terminal tab at any time to watch or step in.

Setup: Settings → AI access (MCP) → "Copy setup command", paste it into a terminal once (`claude mcp add --transport http ...`, token included) and it keeps working.

- The desktop version listens on `127.0.0.1:7717` only (change it with `mcpPort` in `settings.json`); the web version serves it at `/mcp` on its own address. Both require the token.
- Reading a terminal returns what it shows on screen, so full-screen programs like cc and vim read exactly as you see them.
- The AI can only type into and close terminals it opened; terminals you opened are read-only to it.
- The AI can mark a terminal tab (running / done / failed, plus one line): a dot appears on the tab and its project, the status bar sums them up,
  and one click jumps to a tab with a result. Each terminal has its own id in the environment variable `KELPAD_TERMINAL_ID`,
  so a cc running inside Kelpad can mark itself done when it finishes.

## ⌨️ Keyboard shortcuts

On macOS every <kbd>Ctrl</kbd> below becomes <kbd>Cmd</kbd>, and <kbd>Ctrl</kbd> is left to the terminal (<kbd>Ctrl</kbd> + <kbd>C</kbd> always interrupts; copy and paste with <kbd>Cmd</kbd> + <kbd>C</kbd> / <kbd>V</kbd>).
The web version uses <kbd>Ctrl</kbd> in every browser, Mac included: <kbd>Cmd</kbd> + <kbd>T</kbd> / <kbd>W</kbd> belong to the browser and a page can't take them.

| Shortcut | Action |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>P</kbd> | Open a file by name |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Search the whole project |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> | Show / hide the Git panel |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> | New terminal |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | New window (desktop) |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Settings (theme, language, fonts, sizes) |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> then <kbd>Ctrl</kbd> + <kbd>T</kbd> | Choose a theme (arrow keys preview) |
| <kbd>Ctrl</kbd> + <kbd>W</kbd> | In the code popup: close the current file (otherwise left to the terminal) |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | Find in the code; in a terminal, find in its output |
| <kbd>Ctrl</kbd> + click / <kbd>F12</kbd> | In the code: go to definition |
| <kbd>Alt</kbd> + <kbd>←</kbd> | In the code: go back after a jump |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | In the commit message box: commit |
| <kbd>Esc</kbd> | Close the popup |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | In the terminal: copy if text is selected, otherwise interrupt as usual |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> / right-click | Paste (right-click copies when text is selected) |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | Send a newline: a line break in Claude Code, same as Enter in a shell |
| Middle-click a tab | Close that tab |

## ⚙️ Settings

The gear at the right end of the status bar (or <kbd>Ctrl</kbd>+<kbd>,</kbd>) opens Settings: **color theme**, **interface language (English / Simplified Chinese / follow system)**
and **fonts and sizes for interface text, the code popup and the terminal**. The font box suggests installed fonts; changes apply immediately and are saved automatically.
The interface, code and terminal all default to the bundled JetBrains Mono; the terminal uses grayscale text smoothing by default (switch back to ClearType in Settings).
The interface size scales the whole interface, so nothing gets cramped.

Themes are picked the way Zed does it: <kbd>Ctrl</kbd>+<kbd>K</kbd> then <kbd>Ctrl</kbd>+<kbd>T</kbd> (or click the theme in Settings), move with the arrow keys
and the whole interface previews each theme, <kbd>Enter</kbd> applies it and <kbd>Esc</kbd> goes back. Built in: Kelpad Dark, Dark and Islands Dark from JetBrains IDEs, One Dark / Light, Ayu Dark / Light,
Gruvbox Dark / Light, Solarized Dark / Light and Rosé Pine / Dawn; the interface, syntax highlighting and terminal colors all change together.
You can add your own in `settings.json` (see below).

**How files open**: in a popup by default (<kbd>Esc</kbd> takes you back to the terminal), or "Tabs next to terminals": open files sit after
the terminal tabs, the center shows whichever you click, and <kbd>Ctrl</kbd>+<kbd>W</kbd> closes the current file.

Things you rarely change go in `settings.json` (Settings has a button that opens it in Notepad) and take effect on save:

```jsonc
{
  // For repositories whose remote URL contains "match", pass these args to git on push / pull / fetch
  // (for example a different credential helper, or no proxy)
  "gitRemoteArgs": [
    { "match": "git.example.com", "args": ["-c", "http.proxy="] }
  ],
  // Custom status line (like Claude Code's statusLine): run this command in the current project every few seconds and show
  // the first line of its output in the status bar, ANSI colors included; stdin gets {"project": {"name", "path"}, "file": current file}
  "statusLine": { "command": "node D:/tools/kelpad-status.js", "intervalSeconds": 5 },
  // Your own themes: start from "base" (a built-in theme id such as kelpad-dark, islands-dark, one-light) and override any color, written as #rrggbb.
  // Interface: bg (terminal and code background), side (sidebars), hover / active, elev (popups), border, fg / dim / faint / strong (text),
  // accent, selection; red green yellow blue magenta cyan orange comment are both the terminal's 16 colors and the default syntax colors;
  // "syntax" overrides highlighting: keyword string number comment func type prop tag attr op constant meta.
  // Save, then reopen the theme picker (Ctrl+K Ctrl+T)
  "themes": [
    { "id": "my-dark", "name": "My Dark", "base": "islands-dark", "palette": { "accent": "#ff9900" }, "syntax": { "keyword": "#cc7832" } }
  ]
}
```

## 🛠 Build from source

You need [Rust](https://rustup.rs/) (stable) and Node.js 22 or later.

```powershell
git clone https://github.com/eternity4719/Kelpad.git
cd Kelpad\app
npm install
npx tauri dev                 # development mode with live reload of the interface
npx tauri build --no-bundle   # release build: target\release\Kelpad.exe
```

On macOS, `npx tauri build` produces the `.app` and `.dmg` (under `target/release/bundle/`); install the Xcode command line tools first (`xcode-select --install`).

Web version: run `npm run build` in `app` first (the interface is compiled into the binary), then `cargo build --release -p kelpad-server`
in the repository root and start it with `KELPAD_PASSWORD=... target/release/kelpad-server`.

<details>
<summary><b>Project layout</b></summary>

```
core/src/                  core shared by the desktop and web versions (builds on Windows, macOS and Linux)
├─ commands.rs             the table of commands the interface can call
├─ pty.rs                  pseudo-terminal
├─ git.rs                  Git operations
├─ files.rs                directory listing, file reading, file list, project search
├─ definitions.rs          go to definition (matches how each language writes definitions)
├─ preview.rs              the small HTML preview server (project folder as the site root)
├─ proc.rs                 child processes (no console flashes, cleaned up together with Kelpad)
├─ settings.rs             settings.json, installed fonts
├─ i18n.rs                 language of backend messages
└─ store.rs                saved interface state
server/src/                web version: HTTP API, WebSocket (terminals and events), sign-in
app/
├─ src/                    interface (shared by both versions)
│  ├─ App.tsx              layout, project switching, popups, shortcuts
│  ├─ components/          project list, file tree, code viewer, terminal, status bar, popups…
│  │  └─ git/              Git panel, diffs, commit details, branches, remotes
│  ├─ hooks/               Git status, terminal tabs, MCP, custom status line, toasts
│  └─ lib/                 ipc.ts (desktop / web boundary), backend API, language table, editor theme, branch graph, translations
└─ src-tauri/src/          desktop version: wires the core into Tauri, plus Windows-only bits (File Explorer, context menu) and the macOS menu bar (macos.rs)
```

Interface text is written in Chinese and wrapped in `t("…")`; the English table lives in `app/src/lib/i18n.ts`.
Run `npm run i18n:check` in `app/` to find untranslated strings.

</details>

## 📦 Releases

Bump the version in `app/src-tauri/tauri.conf.json` and push to `main`: GitHub Actions builds the Windows exe, the macOS dmg and the web version (Linux x64 / arm64 binaries and the Docker image
`ghcr.io/eternity4719/kelpad`), tags the commit and publishes a release
with notes from `.github/release-notes/v<version>.md`. Every download is built by Actions from that version's source and comes with `SHA256SUMS.txt`.

## 📄 License

[GPL-3.0](LICENSE)

The desktop version bundles `conpty.dll` and `OpenConsole.exe` from Microsoft's [Windows Terminal](https://github.com/microsoft/terminal) (MIT);
see [app/src-tauri/conpty](app/src-tauri/conpty).
The default font, [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (SIL OFL 1.1), is bundled with the interface.
