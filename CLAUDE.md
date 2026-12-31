# Kelpad

一个窗口管所有项目的轻量代码工作台:多标签终端(可分屏)+ 目录树 + 高亮看代码 + Git 面板 + HTML 预览 + 快速打开 / 全项目搜索。
**没有语言服务**(2026-12-13 用户定:「没什么卵用还吃性能,正常编译就能看出来错误」,整个删了),别再加回来。
跳到定义(2026-12-31 按 issue #1 加)不靠它:`core/src/definitions.rs` 按名字用正则现找,见「结构」。
Tauri 2(Rust 后端)+ React 19 + TypeScript。桌面版有 Windows 和 macOS(2026-12-13 加,dmg 通用版,只做本地签名、没公证);
另有网页版(Docker,Linux),同一套界面和内核。
公开仓库,放 GitHub(`eternity4719/Kelpad`)。

## 常用命令

```
# app/ 下
npm run build                  # 类型检查 + 打包界面(改完界面必跑;网页版把 app/dist 编进程序,也要先跑它)
npx tauri dev                  # 开发模式
npx tauri build --no-bundle    # 桌面发布版 exe,在仓库根的 target/release/Kelpad.exe(cargo workspace,产物不在 src-tauri 下了)
# 仓库根下
cargo check --workspace                                         # 三个 crate 一起查
cargo check -p kelpad-server --target x86_64-unknown-linux-gnu  # 网页版在 Linux 上编不编得过(本机没 Docker,只能这样查)
# macOS 桌面版编不编得过(本机没 Mac):objc2-exception-helper 要 C 编译器,用假的顶上,check 不链接用不到产物
CC_aarch64_apple_darwin=<假cc.exe> AR_aarch64_apple_darwin=<假ar.exe> cargo check -p kelpad --target aarch64-apple-darwin
cargo build -p kelpad-server   # 网页版;本机试跑:KELPAD_PASSWORD=testpass123 KELPAD_PORT=18080 KELPAD_PREVIEW_PORT=18081 target/debug/kelpad-server.exe
```

网页版本机测法:上面那样起在 18080,浏览器开 `http://127.0.0.1:18080` 登录(测试密码 `testpass123`),终端是 Windows 上的 PowerShell,
路径分隔符跟服务器走(本机试跑是 `\`,Docker 里是 `/`)。本机没有 Docker,镜像只能在 Actions 上验。

编 Rust 时按全局规矩限线程、降优先级:`CARGO_BUILD_JOBS=6`,进程优先级 Idle(首次全量约 2 分钟)。

**改完直接关掉 Kelpad、编好重新打开,不用看终端里在跑什么、不用问**(2026-12-13 用户定:「我都是测试」)。
只要确认要关的 Kelpad 不是自己这个会话所在的(查自己的进程链,自己在 Kelpad 终端里就别关)。
运行中的 exe 被锁、不能覆盖:先 CloseMainWindow 关掉再编,编完 `explorer.exe target\release\Kelpad.exe` 打开(别直接 Start-Process,会带上 NO_COLOR)。

## 界面原则(用户定的)

- **主界面布局固定不动;diff、提交详情这类临时查看的内容一律弹窗,看完 Esc 关掉**。
  用户嫌 Zed 把 diff 塞进侧边窗口、看完还要把终端拖回来(2026-12-13)。新加功能先想「这是常驻的还是看一眼就走的」,看一眼的做弹窗。
- **中间只有终端;看代码也是弹窗**(`CodeModal`,2026-12-13 用户定):顶上标签同时开几个文件,Esc 收起只是藏起来不卸载
  (滚动位置不丢)。打开文件的入口(目录树、Ctrl+P、搜索、diff 里的「打开文件」)都是先关当前弹窗再开代码窗,
  反过来代码窗刚弹出就被关掉;关弹窗后焦点还给终端,紧接着又开了弹窗就不抢。
- 一个窗口管所有项目,左边项目列表切换,每个项目一套打开的文件和终端;切项目只换显示,终端进程不停。
  也能开多个窗口(2026-12-14 用户要的,「有些人不喜欢全部项目才一个窗口」):每个窗口一组项目,项目右键「移到新窗口」终端跟着搬、进程不停。
- 界面多语言(简体中文 / English,默认跟随系统)。**新加的界面文字一律写中文原文包 `t("…")`**(`lib/i18n.ts`),
  同时往那里的 `EN` 对照表加英文;占位符写 `{名字}`。写在对象里、用时再 t() 的(状态名、设置行)也要进对照表。
  改完跑 `npm run i18n:check`(`app/scripts/i18n-check.mjs`):列出没包 t() 的中文和缺英文的条目;有意不翻的行尾写 `// i18n-ignore`。
  后端给界面看的文字(报错)用 `crate::tr!("中文 {x}", "English {x}")`,界面切语言时会调 `set_language`。
  快捷键按物理键位认(`e.code`):中文输入法开着时 `e.key` 可能是「Process」或全角符号。

## 结构

cargo workspace 三个 crate:`core`(内核,不碰 Tauri,Windows 和 Linux 都能编)、`app/src-tauri`(桌面版)、`server`(网页版)。
**加后端命令只改 `core/src/commands.rs` 那张表**(命令名 + 驼峰参数 → JSON),桌面版的 `call` 命令和网页版的 `POST /api/call/<命令>` 都转到它;
前端一律经 `app/src/lib/ipc.ts`(`call` / `listen` / `ptySpawn` / `fileUrl` / `openExternal`),**界面代码不直接 import `@tauri-apps`**
(例外:`App.tsx` 拖放和选文件夹、`appearance.ts` 缩放,都先判 `IS_TAURI`)。只有桌面才有的(资源管理器、右键菜单、记事本)走 `desktop()`,
界面上按 `IS_TAURI` 藏掉入口(只有 Windows 有的再加 `!IS_MAC_APP`)。路径分隔符用 `ipc.SEP`(Mac 桌面版是 `/`,网页版跟服务器走),找最后一个分隔符用 `api.lastSep`,别写死 `\\`。

MCP(`core/src/mcp.rs` + `app/src/hooks/useMcp.ts` + `app/src/lib/termRegistry.ts`):给 Claude Code 这些 AI 操作 Kelpad。
后端只做 JSON-RPC(Streamable HTTP 里「POST 一条、直接回 JSON」那部分,不推流)和口令核对(`mcp-token` 存配置目录,重启不变),
工具调用转成 `mcp-request` 事件给界面,界面做完调 `mcp_reply`;**加工具要两边一起改**(`mcp.rs` 的 `tools()` 写说明,`useMcp.ts` 的 `run` 写做法)。
桌面版单独听 127.0.0.1:7717(核对 Host 防 DNS 重绑定,`settings.json` 的 `mcpPort` 改端口);网页版挂在 axum 的 `/mcp`,只有前台那个网页响应。
读终端读 xterm 画好的屏幕(`readScreen`,从最后一行有字的往上数,别从屏幕最底下数:输出少时底下全空,会读成空的),不是原始输出;
终端状态标记(`set_terminal_status`)存在标签上(`TermTab.status`),只在页面内存里,刷新就没;每个终端的环境变量有 `KELPAD_TERMINAL_ID`,里面的 cc 靠它标自己。
自定义状态栏在 `core/src/statusline.rs`(`settings.json` 的 `statusLine`,`proc::shell` 跑,5 秒超时,取第一行),
界面 `hooks/useStatusLine.ts` 定时调、`lib/ansi.ts` 解颜色。「文件打开方式」= `appearance.codeLayout`(popup / tabs),
tabs 时 `CodeModal` 以 `inline` 嵌进终端区域,中间显示文件还是终端记在 `ProjectView.fileShown`。
往终端输入、关终端只许对 AI 自己开的(`mcpOwned`)。
藏着开的终端量不出尺寸,先给 120×40,切过去再按实际大小量(不然只有十来列宽,cc 全挤成一条)。
本机测法:`%APPDATA%\com.kelpad.app\mcp-token` 拿口令,curl POST `http://127.0.0.1:7717/mcp`;**请求体里的路径写正斜杠**(bash 会把 `\\` 吃成一个,JSON 就坏了)。

内核 `core/src/`:
- `commands.rs`:命令总表 `Core::call`,会阻塞(跑 git、等界面回 MCP 的结果),调用方放阻塞线程。
- `http.rs`:预览和桌面版 MCP 共用的小 HTTP 服务:每个连接一个线程、最多 64 个,读请求 10 秒超时,请求头 16 KB 上限,请求体先问调用方许读多少(MCP 口令不对就是 0,不读)。`secret.rs`:随机口令、按位比较口令。
- `preview.rs`:HTML 预览。项目文件夹当网站根,网址 `/<口令>/<路径>`(口令随机、只在内存),目录不带斜杠先 301、目录找 index.html、
  无扩展名试 `.html`、`..` 和符号链接出项目一律 404;页面里以 `/` 开头的路径靠 Referer 认出口令 307 跳回去。
  预览**单独一个端口**(桌面版 127.0.0.1 随机端口 + 核对 Host;网页版 `KELPAD_PREVIEW_PORT` 默认 8081),和 Kelpad 不同源,
  iframe 才能给 `allow-same-origin`(不给的话浏览器只发不带路径的 Referer,`/` 开头的路径认不出来),预览页的脚本又碰不到 Kelpad 的接口。
  别把预览挂回 Kelpad 自己的端口下。
- 自带新版 ConPTY(`app/src-tauri/conpty/` + `src/conpty.rs`,来源、版本、校验值见那里的 README):**Win10 系统自带的 ConPTY 会删掉 SGR 2「暗淡」**
  (2026-12-13 抓包实测:`ESC[2m` 整个丢,`ESC[97;2;3m` 只剩斜体和亮白),PowerShell 补全预测、cc 的灰字全变白。两个文件编进 exe,
  启动时解压到 `%LOCALAPPDATA%\Kelpad\conpty\<版本>\` 再 `SetDllDirectoryW`,portable-pty 加载 `conpty.dll` 就先找到它。
  终端灰字又变白了先查 Kelpad 起的终端是不是挂在这个目录的 OpenConsole.exe 下。网页版(Linux openpty)没有这个问题。
- 终端字宽:装了 `@xterm/addon-unicode-graphemes`(Unicode 15 宽度 + emoji 组合当一个字,官方标实验性),
  不装的话 ❤️ 这类带变体符的、👍🏽、👨‍👩‍👧 宽度和 ConPTY 对不上,字叠在一起。改终端渲染、换 ConPTY 版本后跑
  `app/scripts/term-test.ps1`(宽度、文字样式、颜色、超链接),在 Kelpad 和 Windows Terminal 里各跑一遍对比截图。
  2026-12-13 对比结果:都对得上;只有 ⏺ ✳ 这类「默认文字样式」的符号 WT 画成彩色 emoji,宽度不变,不用管。
- 终端里的网址和 OSC 8 超链接点了都走 `openExternal`(系统浏览器),不用 xterm 默认的 window.open。
- `pty.rs`:伪终端。shell 只认白名单 id(`list_shells`;Windows 上 pwsh/powershell/cmd/Git Bash,Linux 上 bash/zsh/fish/sh 里装了的),前端不能传任意程序路径;
  启动时去掉 `NO_COLOR`(从 Claude Code 里启动会带上它,终端全变黑白)。
- `files.rs`:只读,不写项目文件。编码按 BOM → UTF-8 → GBK 认;`list_files` / `search_text` 用 `ignore` 按 .gitignore 遍历。
- `definitions.rs`:跳到定义。每种语言一张规则表(`rules()`:作用域 + 正则,`{n}` 是名字),缩进判断作用域和「是不是类型的成员」;
  本文件先找最近的局部变量 / 参数,再找成员,最后全项目(JVM 几种语言一起搜),点号前面的名字和类型名 / 文件名对得上的优先。
  点的就是定义本身时返回空,界面改成全项目搜这个名字。改规则跑 `cargo test -p kelpad-core definitions`,再拿真实项目随机抽名字看跳得对不对。
  界面:`lib/symbols.ts`(认点中的名字、Ctrl+点击 / F12 / 右键 / Alt+←)、App 里「代码里跳转」那节、`DefinitionsModal`(几处时选)。
  代码区的右键菜单挂在 App 最外层:弹窗背景有 `backdrop-filter`,在它里面 `position: fixed` 会按弹窗定位。
- `git.rs`:全部调本机 `git`,查状态带 `--no-optional-locks`(不和终端里的 git 抢锁);拉取只 `--ff-only`,推送从不强推。
  推送/拉取/抓取按 `settings.json` 的 `gitRemoteArgs` 给命中的远端加参数(用户本机给 Codeup 配了 DPAPI 凭据助手,见全局规则)。
- `proc.rs`:起子进程一律 `hidden()`(不弹黑框、`.cmd` 经 cmd.exe);启动时 `contain_children()` 把自己放进
  「句柄关了就杀全部」的作业对象,崩溃或被强杀时终端里的程序也跟着走;要留下来的(记事本)用 `spawn_detached`。
  Linux 上每个子进程自成进程组,`kill_tree` 杀整组。
- `settings.rs`:配置目录下的 `settings.json`(桌面版 `%APPDATA%\com.kelpad.app`,网页版 `KELPAD_DATA`),每次现读。字体字号存在里面的 `appearance`,
  界面保存时只改这一项、别的内容原样留着;`list_fonts` 读注册表 Fonts 键列出本机字体。
- `windows.rs`:多窗口。每个窗口的界面状态(格式由前端 `lib/state.ts` 定)按窗口编号存,整份写进 `state.json`
  (`{"version":2,"windows":[…]}`,老版本的单份当一个窗口);启动时第一份给 `main`,其余按 `w1`、`w2`… 由桌面版开出来。
  界面同步过来每个窗口的项目和终端(`window_sync`,只有桌面版同步)、焦点先后:MCP 的调用按它交给对应窗口
  (终端看谁开着、路径看谁的项目包含、列表类问每个窗口再拼起来;一个都没同步过就照旧广播,网页版就是这样),
  「用 Kelpad 打开」的文件夹也按它找窗口。`Emit` 带目标窗口(None = 全部)。
- 搬终端(`pty.rs` 的 `detach` / `attach`):挂起时输出攒在后端(最多 8 MB),新窗口先用 `@xterm/addon-serialize` 取下的屏幕画上、
  再接上,攒的接着画;进程退出了也留着退出事件等新窗口拿。终端编号按窗口分段(`ipc.TERMINAL_ID_BASE`,w1 从 100001 起),搬过去编号不变。
  桌面版 `lib.rs` 的 `Desk` 记终端归哪个窗口:关掉一个窗口时结束它的终端,**等 2 秒**程序还开着才把项目还给最近用的窗口(`projects-returned`)。
  Windows 上退出程序就是一个个关窗口(任务栏「关闭所有窗口」也是),马上还的话关到最后全并进一个窗口,多窗口永远恢复不出来;
  2 秒内程序退出了就不还,几个窗口下次原样恢复。新窗口照主窗口的配置开(`create_window`),权限文件 `windows: ["*"]`。
  改了字体主题发 `appearance-changed`,别的窗口跟着换。

桌面版 `app/src-tauri/src/`:`lib.rs` 只做接线(`call` 转内核、终端接 Tauri Channel、启动预览小服务)和桌面才有的
(`open_url`、用文本编辑器打开设置);`shell.rs` 是命令行带文件夹、资源管理器右键菜单(只有 Windows)、在资源管理器 / 访达中显示。
平台差异一律 `#[cfg(windows)]` / `#[cfg(target_os = "macos")]` 两路都写(桌面版不在 Linux 上编)。

macOS 桌面版(`macos.rs` + `tauri.macos.conf.json`,后者 Tauri 在 Mac 上自动合并,开打包出 .app / .dmg、本地签名 `-`;
标识符换成 `com.kelpad.desktop`:配置目录以 `.app` 结尾访达会当成应用程序包,Windows 上已有用户的配置目录在 `com.kelpad.app`,不能改):
- 菜单栏自己建:Tauri 自带的有「关闭窗口」Cmd+W,和关文件撞;「编辑」菜单不能删,WebView 里 Cmd+C / V / A 靠它,终端复制粘贴也是(xterm 接复制粘贴事件)。
- 启动时问登录 shell 要 PATH(从访达打开只有系统目录,Homebrew 的 git 找不到);终端没 LANG 时补 `en_US.UTF-8`(不然中文变问号)。
- 界面:`ipc.IS_MAC_APP` 时快捷键认 Cmd(`modKey(e)`),Ctrl 留给终端(Ctrl+C 永远是中断);`t()` 自动把文字里的「Ctrl+」显示成「Cmd+」,
  写快捷键提示照常写 Ctrl。**网页版在 Mac 浏览器里也用 Ctrl**:Cmd+T / W / N 是浏览器的,网页拦不住。
- 设置里的字体提示列表在 Mac 上是空的(`list_fonts` 只读 Windows 注册表)。
- 本机测不了,只在 Actions 上编;改了 Mac 相关的,先在 Actions 页面手动跑一次发版 workflow(只编不发)。

网页版 `server/src/`:`main.rs` 路由(`/api/session`、登录、`/api/call/<命令>`、`/api/file?path=` 给图片、`/api/ws`、界面静态文件);
`auth.rs` 登录(`KELPAD_PASSWORD` 至少 8 位,不设不启动;HttpOnly Cookie;所有登录排队核对,输错停 1 秒再放下一个,并发也只能每秒试一次);
`ws.rs` 每个网页一条 WebSocket,推后端事件(MCP 调用)和终端输出、收终端开写改关,**终端归这条连接,断开就全结束**;WebSocket 核对 Origin。
Docker 镜像 `Dockerfile`(node:22-bookworm-slim 底子,带 git/ssh;程序在 Actions 的 ubuntu-22.04 上编,glibc 要不高于 bookworm 的 2.36)。

前端 `app/src/`:
- `App.tsx`:布局(左栏 / 终端 / Git 面板)、弹窗(`ModalState` 一个联合类型,同时只开一个)、快捷键;所有项目的终端组件一直挂着,只按当前项目和标签显示。
- `hooks/`:`useGitStatus`(每 3 秒查 status、算目录树标记)、`useLsp`(报错和服务状态)、`useTerminals`(标签、分屏)、`useToasts`。
- `components/git/`:Git 面板、`DiffView`(并排 / 内联,一边缺失自动内联)、`DiffModal`、`CommitModal`、`BranchModal`、`HistoryList`。
- `components/MarkdownView.tsx`:Markdown 预览。marked 转 HTML 后**必须过 DOMPurify**(README 里的脚本、事件属性不能在 Kelpad 里跑);
  相对路径的图片用 `ipc.fileUrl`(桌面版 Tauri 的 asset 协议,`tauri.conf.json` 开了 `assetProtocol`,CSP 的 img-src 放了 asset 和 https 给徽章;网页版 `/api/file`)。
- `components/HtmlView.tsx`:HTML 预览,iframe 指向预览小服务(见 `core/src/preview.rs`;CSP 的 frame-src 放了 `http://127.0.0.1:*`)。
  代码窗里 Markdown 和 HTML 都默认预览,右上角切源码。
- `components/Login.tsx`、`FolderPicker.tsx`:网页版的登录页、选服务器上的文件夹(浏览器选不了)。
  链接:`#` 页内跳、http 用浏览器开、相对路径在代码窗里开。代码窗里 Markdown 默认预览,跳到某一行(搜索、问题)时自动切回源码。
- `components/git/RemoteModal.tsx` + 后端 `git_remotes`:地址里的账号密码、令牌在**后端**就换成 `***`,别把原地址传到界面;
  `open_url` 只认 http/https。
- `lib/appearance.ts`:字体字号。界面字号用 WebView 整页缩放(`setZoom`,按钮间距一起放大;网页版用 CSS `zoom`);
  代码字号写 CSS 变量 `--code-size`、终端字号给 xterm,两者都除以缩放倍数,设多大看到就是多大。改了发 `kelpad-appearance` 事件,代码区和终端重新量尺寸。
  网页版的 CSS `zoom` 有三个坑(2026-12-25):鼠标坐标、`getBoundingClientRect` 的值写进样式前要过 `cssPx()`;`vw`/`vh` 也跟着放大,弹窗上限写 `%`;
  xterm 不认外层 zoom,`.terminal-xterm` 用 `--ui-zoom` 抵消掉、字号不除。改定位类的代码把网页版界面字号调到 20 再看一遍。
- 弹出的小菜单一律用 `ContextMenu`(自己会收在窗口里),别手写 `position: fixed` 的下拉。标签栏用 `useTabBar`(切到哪个滚到哪个、滚轮横滚)。
- `lib/themes.ts`:配色主题。每个主题一组基础色板,推出 `:root` 上的 CSS 变量(界面 `--bg`/`--text`/`--danger`…、
  代码高亮 `--syn-*`、编辑器 `--editor-*`、diff `--diff-*`)和终端的 xterm 色值;`components/ThemePicker.tsx` 是 Zed 式的选择框
  (上下键预览、回车定、Esc 还原),Ctrl+K Ctrl+T 打开(Ctrl+K 不拦,照常发给终端)。存在 settings.json 的 `appearance.theme`,
  本地 localStorage 再记一份,启动时先按它上色免得浅色主题闪深色。
  用户自己加的主题写在 settings.json 的 `themes`(后端 `custom_themes` 原样返回,界面 `customTheme` 以 `base` 为底套颜色、写错的跳过),
  启动时和打开主题选择时重读。JetBrains 的 Dark 和 Islands Dark 色值取自 IDEA 安装目录 `lib/intellij.platform.ide.impl.jar` 里的 `themes/expUI/`、`themes/islands/`。
  **样式和组件里一律用变量,不许再写死色值**(有浅色主题,写死的深色在浅色下看不见);半透明写 `color-mix(in srgb, var(--x) 15%, transparent)`。
  `lib/editorTheme.ts` 也是读变量,切主题不重建编辑器。例外:项目头像的彩色(`ProjectList`)深浅都看得清,固定不变。提交历史的分支线跟主题走(`--lane-0`…`--lane-7`,主线是主题色);
  SVG 里用变量要写在 `style` 里,`stroke=` / `fill=` 属性不认 `var()`。
- `lib/graph.ts`:提交历史分支线的车道算法。`lib/phrases.ts`:CodeMirror 自带文字的中文。
- `lib/languages.ts`:扩展名 → 高亮;没有 Lezer 语法的用 `@codemirror/legacy-modes`。

## 踩过的坑

- xterm 用 Canvas/WebGL 画字,**字体不能写 CSS 变量**,要写死字体名。
- **用户报「中文模糊、粗细不一」先查终端字体自带不带中文**(2026-12-14):Maple Mono NF CN 这类带中文的等宽字体,中文字形没做小字号的像素对齐,
  13~16px 下笔画压在半个像素上,怎么调粗细、抗锯齿都糊。换成不带中文的(JetBrains Mono、Consolas),中文落到微软雅黑上就清楚了;
  IDEA 看着清楚就是这个原因(默认 JetBrains Mono,中文走雅黑)。用户本机的 JetBrains Mono 是从 IDEA 的 `jbr/lib/fonts` 装到用户字体里的。
  所以界面、代码、终端默认字体都是 JetBrains Mono(`@fontsource-variable/jetbrains-mono` 打包进界面,本机装了的优先),终端默认灰度抗锯齿;
  xterm 建的时候就量字宽,App 等 `webFontsReady()` 再放出界面状态建终端。
- **终端里个别字画成别的字的碎片(带着别的颜色)是 `@xterm/addon-webgl` 0.19.0 的字形贴图 bug**(2026-12-15 用户截图「胡」变成红色乱块):
  共用贴图合并页后按每页各自的版本号判断要不要重传显卡,版本号撞上就用了旧页。先在 `vite.config.ts` 打过补丁,
  2026-12-20 整套 xterm 换成 beta(`6.1.0-beta.340` 一族,0.20 的 webgl 已改成全局递增 `++nextVersion`),补丁删了。
  **xterm 一族钉死具体 beta 版本、一起升**(插件的 peerDependencies 要求同一批核心库),升完跑 `term-test.ps1`;0.20 / 6.1 正式版出来后换回正式版。
- **建窗口的命令必须是 async**(`open_window`):Windows 上在同步命令里建窗口会死锁(WebView2 的问题,Tauri 文档写着),
  2026-12-14 第一版多窗口就是这样,点「新窗口」整个程序卡死。
- **前端 `listen` 要带 `target: WINDOW_LABEL`**(`ipc.listen` 已经带了):Tauri 2 不带 target 默认收「任意目标」,
  后端 `emit_to` 发给别的窗口的也会收到,MCP 调用被几个窗口同时执行、谁先回算谁的(测出来是时好时坏的「no terminal」)。
- 测多窗口不用关掉自己所在的 Kelpad:`npx tauri build --no-bundle --config <只写 {"identifier":"com.kelpad.test"} 的文件>` 编个测试版,
  配置目录、单实例都和正式版分开;它的 `settings.json` 写 `"mcpPort": 7718` 就能用 MCP 驱动。测完删 `%APPDATA%` 和 `%LOCALAPPDATA%` 下的 `com.kelpad.test`。
  脚本点击前已经在最前面就别再激活窗口:激活会触发 blur,右键菜单收起,点击落到下面的项目上。
- 不要 React StrictMode:开发模式会把终端组件挂两次,起两个 shell。
- ConPTY 在程序退出后读端不结束,要在等待线程里把伪终端关掉(`pty.rs` 里 wait 之后 remove)。
- 用模拟按键(SendKeys)测终端会被中文输入法改写(空格被吃、单词被联想),测输入走剪贴板粘贴。
- 从 Claude Code 里启动 GUI 程序用 `explorer.exe <exe>`,别直接 Start-Process,否则会继承 `NO_COLOR=1`。
- 起子进程读输出,标准输出和标准错误都要另开线程一直读走(不读缓冲区满了程序卡住、永远不退出,见 statusline.rs)。
- 终端写入走每个终端自己的写线程(`pty.rs`):程序不读输入时写会卡住,不能在界面线程或 WebSocket 循环里直接写。
- PowerShell 的灰字是 PSReadLine 的历史预测,按 → / End 接受;Tab 是补全命令名,和灰字无关(`y` + Tab 补成 `Y:`,
  那是 PowerShell 自带的切盘符函数)。用户报「补全不对」先在 Windows Terminal 里对照,别先当成 Kelpad 的 bug(2026-12-13)。
- **用 MCP 在终端里测试,清空一行发 Esc 或关掉终端,绝不发回车**:2026-12-13 补全出 `yarn.cmd` 后发空行回车,
  在 Kelpad 和 mcyyy-next 里各跑了一次 `yarn install`。
- 截图测试:`kp.ps1` 这类脚本用 DwmGetWindowAttribute 取窗口位置、剪贴板粘贴输入;
  给 README 截图别带出私有项目名、邮箱(git log 默认格式带邮箱)。
  **发按键、点击之前必须确认 Kelpad 在最前面**(GetForegroundWindow),用户在用别的窗口时系统不让抢前台,
  点击会落到用户的窗口上(2026-12-13 点到了用户开着的网页);截图用 PrintWindow 只抓 Kelpad 自己,别用 CopyFromScreen 拍屏幕。
  脚本里有中文要存成带 BOM 的 UTF-8,不然 PowerShell 5.1 解析失败。

## 发版

照用户其他 Tauri 项目(EternalAFK):改 `app/src-tauri/tauri.conf.json` 的版本号推到 main 就自动编、打标签、发 Release,
同一个提交里写 `.github/release-notes/v<版本>.md`(格式照 Vatrix:一句话概括、按主题分节、末尾下载表)。
`app/package.json` 和 `Cargo.toml` 的版本号跟着改。改 workflow 推之前 `npx -y @action-validator/cli .github/workflows/release.yml` 校验。
