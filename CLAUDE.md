# Kelpad

一个窗口管所有项目的轻量代码工作台:多标签终端 + 目录树 + 高亮看代码,之后加 Git 面板和语言服务。
Tauri 2(Rust 后端)+ React 19 + TypeScript,只做 Windows。公开仓库,放 GitHub(`eternity4719/Kelpad`)。

## 常用命令(都在 `app/` 下)

```
npm run build                  # 类型检查 + 打包界面(改完界面必跑)
npx tauri dev                  # 开发模式
npx tauri build --no-bundle    # 发布版 exe,在 src-tauri/target/release/Kelpad.exe
```

编 Rust 时按全局规矩限线程、降优先级:`CARGO_BUILD_JOBS=6`,进程优先级 Idle(首次全量约 2 分钟)。

## 界面原则(用户定的)

- **主界面布局固定不动;diff、提交详情这类临时查看的内容一律弹窗,看完 Esc 关掉**。
  用户嫌 Zed 把 diff 塞进侧边窗口、看完还要把终端拖回来(2026-12-13)。新加功能先想「这是常驻的还是看一眼就走的」,看一眼的做弹窗。
- 一个窗口管所有项目,左边项目列表切换,每个项目一套打开的文件和终端;切项目只换显示,终端进程不停。
- 界面中文。

## 结构

- `app/src-tauri/src/pty.rs`:伪终端。shell 只认白名单 id(`list_shells`),前端不能传任意程序路径;
  启动时去掉 `NO_COLOR`(从 Claude Code 里启动会带上它,终端全变黑白)。
- `app/src-tauri/src/files.rs`:只读,不写项目文件。编码按 BOM → UTF-8 → GBK 认。
- `app/src-tauri/src/store.rs`:界面状态整份 JSON 存 `%APPDATA%\com.kelpad.app\state.json`,格式由前端 `lib/state.ts` 定。
- `app/src/App.tsx`:布局和全部状态;所有项目的终端组件一直挂着,只按当前项目和标签显示。
- `app/src/lib/languages.ts`:扩展名 → 高亮;没有 Lezer 语法的用 `@codemirror/legacy-modes`。

## 踩过的坑

- xterm 用 Canvas/WebGL 画字,**字体不能写 CSS 变量**,要写死字体名。
- 不要 React StrictMode:开发模式会把终端组件挂两次,起两个 shell。
- ConPTY 在程序退出后读端不结束,要在等待线程里把伪终端关掉(`pty.rs` 里 wait 之后 remove)。
- 用模拟按键(SendKeys)测终端会被中文输入法改写(空格被吃、单词被联想),测输入走剪贴板粘贴。
- 从 Claude Code 里启动 GUI 程序用 `explorer.exe <exe>`,别直接 Start-Process,否则会继承 `NO_COLOR=1`。

## 发版

照用户其他 Tauri 项目(EternalAFK):改 `app/src-tauri/tauri.conf.json` 的版本号推到 main 就自动编、打标签、发 Release,
同一个提交里写 `.github/release-notes/v<版本>.md`(格式照 Vatrix:一句话概括、按主题分节、末尾下载表)。
`app/package.json` 和 `Cargo.toml` 的版本号跟着改。改 workflow 推之前 `npx -y @action-validator/cli .github/workflows/release.yml` 校验。
