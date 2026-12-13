# Kelpad

一个窗口管所有项目的轻量代码工作台:多标签终端(可分屏)+ 目录树 + 高亮看代码 + Git 面板 + 语言服务报错 + 快速打开 / 全项目搜索。
Tauri 2(Rust 后端)+ React 19 + TypeScript,只做 Windows。公开仓库,放 GitHub(`eternity4719/Kelpad`)。

## 常用命令(都在 `app/` 下)

```
npm run build                  # 类型检查 + 打包界面(改完界面必跑)
npx tauri dev                  # 开发模式
npx tauri build --no-bundle    # 发布版 exe,在 src-tauri/target/release/Kelpad.exe
```

编 Rust 时按全局规矩限线程、降优先级:`CARGO_BUILD_JOBS=6`,进程优先级 Idle(首次全量约 2 分钟)。

**改完直接关掉 Kelpad、编好重新打开,不用看终端里在跑什么、不用问**(2026-12-13 用户定:「我都是测试」)。
只要确认要关的 Kelpad 不是自己这个会话所在的(查自己的进程链,自己在 Kelpad 终端里就别关)。
运行中的 exe 被锁、不能覆盖:先 CloseMainWindow 关掉再编,编完 `explorer.exe target\release\Kelpad.exe` 打开(别直接 Start-Process,会带上 NO_COLOR)。

## 界面原则(用户定的)

- **主界面布局固定不动;diff、提交详情这类临时查看的内容一律弹窗,看完 Esc 关掉**。
  用户嫌 Zed 把 diff 塞进侧边窗口、看完还要把终端拖回来(2026-12-13)。新加功能先想「这是常驻的还是看一眼就走的」,看一眼的做弹窗。
- **中间只有终端;看代码也是弹窗**(`CodeModal`,2026-12-13 用户定):顶上标签同时开几个文件,Esc 收起只是藏起来不卸载
  (文件一直挂在语言服务上、滚动位置不丢)。打开文件的入口(目录树、Ctrl+P、搜索、问题、diff 里的「打开文件」)都是先关当前弹窗再开代码窗,
  反过来代码窗刚弹出就被关掉;关弹窗后焦点还给终端,紧接着又开了弹窗就不抢。
- 一个窗口管所有项目,左边项目列表切换,每个项目一套打开的文件和终端;切项目只换显示,终端进程不停。
- 界面多语言(简体中文 / English,默认跟随系统)。**新加的界面文字一律写中文原文包 `t("…")`**(`lib/i18n.ts`),
  同时往那里的 `EN` 对照表加英文;占位符写 `{名字}`。写在对象里、用时再 t() 的(状态名、设置行)也要进对照表。
  改完跑 `npm run i18n:check`(`app/scripts/i18n-check.mjs`):列出没包 t() 的中文和缺英文的条目;有意不翻的行尾写 `// i18n-ignore`。
  后端给界面看的文字(报错、语言服务状态)用 `crate::tr!("中文 {x}", "English {x}")`,界面切语言时会调 `set_language`。
  快捷键按物理键位认(`e.code`):中文输入法开着时 `e.key` 可能是「Process」或全角符号。

## 结构

后端 `app/src-tauri/src/`:
- `pty.rs`:伪终端。shell 只认白名单 id(`list_shells`),前端不能传任意程序路径;
  启动时去掉 `NO_COLOR`(从 Claude Code 里启动会带上它,终端全变黑白)。
- `files.rs`:只读,不写项目文件。编码按 BOM → UTF-8 → GBK 认;`list_files` / `search_text` 用 `ignore` 按 .gitignore 遍历。
- `git.rs`:全部调本机 `git`,查状态带 `--no-optional-locks`(不和终端里的 git 抢锁);拉取只 `--ff-only`,推送从不强推。
  推送/拉取/抓取按 `settings.json` 的 `gitRemoteArgs` 给命中的远端加参数(用户本机给 Codeup 配了 DPAPI 凭据助手,见全局规则)。
- `lsp.rs`:LSP 客户端。按扩展名挑服务(`DEFS`),每个「项目 × 服务」一个进程;报错经 `lsp-diagnostics` 事件推给界面,
  状态经 `lsp-status`。服务端发来的请求一律要回(不回有的服务会卡住)。重启后 key 不变,界面按 `pid` 分新旧进程。
- `proc.rs`:起子进程一律 `hidden()`(不弹黑框、`.cmd` 经 cmd.exe);启动时 `contain_children()` 把自己放进
  「句柄关了就杀全部」的作业对象,崩溃或被强杀时语言服务也跟着走;要留下来的(记事本)用 `spawn_detached`。
- `settings.rs`:`%APPDATA%\com.kelpad.app\settings.json`,每次现读。字体字号存在里面的 `appearance`,
  界面保存时只改这一项、别的内容原样留着;`list_fonts` 读注册表 Fonts 键列出本机字体。
- `store.rs`:界面状态整份 JSON 存 `state.json`,格式由前端 `lib/state.ts` 定。

前端 `app/src/`:
- `App.tsx`:布局(左栏 / 终端 / Git 面板)、弹窗(`ModalState` 一个联合类型,同时只开一个)、快捷键;所有项目的终端组件一直挂着,只按当前项目和标签显示。
- `hooks/`:`useGitStatus`(每 3 秒查 status、算目录树标记)、`useLsp`(报错和服务状态)、`useTerminals`(标签、分屏)、`useToasts`。
- `components/git/`:Git 面板、`DiffView`(并排 / 内联,一边缺失自动内联)、`DiffModal`、`CommitModal`、`BranchModal`、`HistoryList`。
- `components/MarkdownView.tsx`:Markdown 预览。marked 转 HTML 后**必须过 DOMPurify**(README 里的脚本、事件属性不能在 Kelpad 里跑);
  相对路径的图片用 `convertFileSrc` 走 Tauri 的 asset 协议(`tauri.conf.json` 开了 `assetProtocol`,CSP 的 img-src 放了 asset 和 https 给徽章)。
  链接:`#` 页内跳、http 用浏览器开、相对路径在代码窗里开。代码窗里 Markdown 默认预览,跳到某一行(搜索、问题)时自动切回源码。
- `components/git/RemoteModal.tsx` + 后端 `git_remotes`:地址里的账号密码、令牌在**后端**就换成 `***`,别把原地址传到界面;
  `open_url` 只认 http/https。
- `lib/appearance.ts`:字体字号。界面字号用 WebView 整页缩放(`setZoom`,按钮间距一起放大);
  代码字号写 CSS 变量 `--code-size`、终端字号给 xterm,两者都除以缩放倍数,设多大看到就是多大。改了发 `kelpad-appearance` 事件,代码区和终端重新量尺寸。
- `lib/graph.ts`:提交历史分支线的车道算法。`lib/phrases.ts`:CodeMirror 自带文字的中文。
- `lib/languages.ts`:扩展名 → 高亮;没有 Lezer 语法的用 `@codemirror/legacy-modes`。

## 踩过的坑

- xterm 用 Canvas/WebGL 画字,**字体不能写 CSS 变量**,要写死字体名。
- 不要 React StrictMode:开发模式会把终端组件挂两次,起两个 shell。
- ConPTY 在程序退出后读端不结束,要在等待线程里把伪终端关掉(`pty.rs` 里 wait 之后 remove)。
- 用模拟按键(SendKeys)测终端会被中文输入法改写(空格被吃、单词被联想),测输入走剪贴板粘贴。
- 从 Claude Code 里启动 GUI 程序用 `explorer.exe <exe>`,别直接 Start-Process,否则会继承 `NO_COLOR=1`。
- 语言服务的标准错误要一直读走(不读缓冲区满了会卡住),退出码非 0 时把最后几行带进状态:
  2026-12-13 kotlin-lsp 的预览版过期了,只会「退出代码 7」,看 stderr 才知道是 `This build of kotlin-server has expired`。
- 测试时强杀 Kelpad(Stop-Process)不走正常退出,没有作业对象时语言服务会变成孤儿进程;现在有作业对象兜底,测完照样核对一遍。
- 截图测试:`kp.ps1` 这类脚本用 DwmGetWindowAttribute 取窗口位置、剪贴板粘贴输入;
  给 README 截图别带出私有项目名、邮箱(git log 默认格式带邮箱)。
  **发按键、点击之前必须确认 Kelpad 在最前面**(GetForegroundWindow),用户在用别的窗口时系统不让抢前台,
  点击会落到用户的窗口上(2026-12-13 点到了用户开着的网页);截图用 PrintWindow 只抓 Kelpad 自己,别用 CopyFromScreen 拍屏幕。
  脚本里有中文要存成带 BOM 的 UTF-8,不然 PowerShell 5.1 解析失败。

## 发版

照用户其他 Tauri 项目(EternalAFK):改 `app/src-tauri/tauri.conf.json` 的版本号推到 main 就自动编、打标签、发 Release,
同一个提交里写 `.github/release-notes/v<版本>.md`(格式照 Vatrix:一句话概括、按主题分节、末尾下载表)。
`app/package.json` 和 `Cargo.toml` 的版本号跟着改。改 workflow 推之前 `npx -y @action-validator/cli .github/workflows/release.yml` 校验。
