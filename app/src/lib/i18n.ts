// 界面语言。代码里直接写中文原文、外面包 t():中文时原样返回,别的语言按对照表换;
// 对照表里没有的原样显示中文(漏翻一眼就能看出来)。占位符写 {名字},t("{n} 个文件", { n: 3 })
import { useSyncExternalStore } from "react";
import { call } from "./ipc";

export type Lang = "zh-CN" | "en";

/** 设置里的选项;null = 跟随系统 */
export const LANG_OPTIONS: { id: Lang | null; label: string }[] = [
  { id: null, label: "跟随系统" },
  { id: "zh-CN", label: "简体中文" },
  { id: "en", label: "English" },
];

export const LANG_EVENT = "kelpad-lang";

const detect = (): Lang => (navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en");

let lang: Lang = detect();
const subscribers = new Set<() => void>();

export const getLang = () => lang;

/** 按设置切换语言(null 跟随系统);后端的报错和状态提示跟着切 */
export function setLanguage(pref: string | null) {
  const next: Lang = pref === "en" || pref === "zh-CN" ? pref : detect();
  void call("set_language", { lang: next }).catch(() => {});
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  subscribers.forEach((f) => f());
  window.dispatchEvent(new Event(LANG_EVENT));
}

/** 在根组件里调一次:语言变了整个界面重新渲染 */
export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
    () => lang,
  );
}

export function t(zh: string, vars?: Record<string, string | number>): string {
  const s = lang === "zh-CN" ? zh : (EN[zh] ?? zh);
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

const EN: Record<string, string> = {
  // 通用
  "跟随系统": "Follow system",
  "关闭 (Esc)": "Close (Esc)",
  "取消": "Cancel",
  "刷新": "Refresh",
  "读取中…": "Loading…",
  "{n} 个文件": "{n} files",
  "{n} 行": "{n} lines",
  "第 {n} 行": "line {n}",
  "纯文本": "Plain text",

  // 项目、欢迎页、目录树
  "项目": "Projects",
  "添加项目文件夹": "Add project folder",
  "选择项目文件夹": "Choose a project folder",
  "打开这个文件夹": "Open this folder",
  "上一级": "Up one level",
  "这里没有子文件夹": "No subfolders here",
  "密码": "Password",
  "密码不对": "Wrong password",
  "登录": "Sign in",
  "从列表移除(不会删除文件)": "Remove from list (files are kept)",
  "一个窗口管所有项目:多标签终端、目录树、看代码、Git。": "One window for all your projects: tabbed terminals, file tree, code viewer and Git.",
  "项目会记在左边的列表里,下次打开还在。": "Projects stay in the list on the left for next time.",

  // 代码窗
  "关闭这个文件 (Ctrl+W)": "Close this file (Ctrl+W)",
  "没找到定义": "No definition found",
  "定义在库里,没法打开:{uri}": "The definition is inside a library and can't be opened: {uri}",
  "图片": "Image",
  "图片打不开": "Can't open the image",
  "点一下缩到放得下": "Click to fit",
  "点一下看原始大小": "Click for actual size",

  // 目录树右键、拖放、右键菜单、终端搜索
  "打开": "Open",
  "复制路径": "Copy path",
  "复制相对路径": "Copy relative path",
  "在资源管理器中显示": "Reveal in File Explorer",
  "在这里开终端": "Open terminal here",
  "松开:文件夹加成项目,文件在代码窗里打开": "Drop: folders become projects, files open in the code popup",
  "右键菜单": "Context menu",
  "在资源管理器里右键文件夹,多一项「用 Kelpad 打开」;Windows 11 要先点「显示更多选项」":
    "Adds \"Open with Kelpad\" when you right-click a folder in File Explorer; on Windows 11 it's under \"Show more options\"",
  "加到资源管理器右键菜单": "Add to the File Explorer context menu",
  "用 Kelpad 打开": "Open with Kelpad",
  "在终端输出里找": "Find in terminal output",
  "上一个 (Shift+Enter)": "Previous (Shift+Enter)",
  "下一个 (Enter)": "Next (Enter)",
  "源码": "Source",
  "预览": "Preview",
  "说明": "Note",
  "提示": "Tip",
  "重要": "Important",
  "警告": "Warning",
  "小心": "Caution",
  "二进制文件({size}),不预览": "Binary file ({size}), not shown",
  "文件太大({size}),不打开": "File too large ({size}), not opened",

  // 快速打开、搜索
  "在 {n} 个文件里找…": "Search {n} files…",
  "正在列出文件…": "Listing files…",
  "没有匹配的文件": "No matching files",
  "全项目搜索": "Search in project",
  "{files} 个文件 · {hits} 处": "{files} files · {hits} matches",
  "(只显示前这么多)": " (showing the first ones only)",
  "搜索整个项目(至少两个字)": "Search the whole project (at least 2 characters)",
  "区分大小写": "Match case",
  "正则表达式": "Regular expression",
  "没找到": "No results",

  // 终端
  "新开终端 (Ctrl+Shift+T)": "New terminal (Ctrl+Shift+T)",
  "选择终端类型": "Choose terminal type",
  "取消分屏": "Unsplit",
  "左右分屏(右边新开一个终端)": "Split (opens a new terminal on the right)",
  "命令提示符": "Command Prompt",
  "[进程已退出,代码 {code}]": "[process exited with code {code}]",

  // 状态栏
  "切换分支": "Switch branch",
  "(游离 HEAD)": "(detached HEAD)",
  "领先 / 落后远端": "Ahead / behind remote",
  "问题": "Problems",
  "语言服务": "Language servers",
  "Git 面板 (Ctrl+Shift+G)": "Git panel (Ctrl+Shift+G)",
  "设置:字体、字号、语言 (Ctrl+,)": "Settings: fonts, language (Ctrl+,)",

  // 语言服务
  "{n} 条": "{n}",
  "打开的文件里没有问题": "No problems in open files",
  "启动中": "Starting",
  "运行中": "Running",
  "已停止": "Stopped",
  "没装": "Not installed",
  "已关闭": "Disabled",
  "打开设置": "Open settings",
  "还没有启动任何语言服务": "No language server has started yet",
  "重启": "Restart",
  "停止": "Stop",
  "打开某种语言的文件时自动启动对应的语言服务,用来在代码里标出报错。Kotlin 用 kotlin-lsp,TS/JS 用 typescript-language-server,Rust 用 rust-analyzer,Java 用 jdtls,Python 用 pyright,Go 用 gopls;没装的不会启动。刚启动时要导入工程、建索引,头几十秒的报错不准。":
    "Opening a file starts the matching language server, which marks errors in the code. Kotlin uses kotlin-lsp, TS/JS typescript-language-server, Rust rust-analyzer, Java jdtls, Python pyright, Go gopls; servers that aren't installed are skipped. A server first imports the project and builds its index, so errors in the first few dozen seconds may be inaccurate.",

  // 设置
  "设置": "Settings",
  "语言": "Language",
  "界面文字用哪种语言": "Language of the interface",
  "终端": "Terminal",
  "外观": "Appearance",
  "文件打开方式": "How files open",
  "自定义状态栏(settings.json 的 statusLine)": "Custom status line (statusLine in settings.json)",
  "状态栏命令出错": "Status line command failed",
  "AI 标记的终端:进行中 {r} · 完成 {d} · 出错 {e}(点了跳到有结果的那个)":
    "Terminals marked by AI: {r} running · {d} done · {e} failed (click to jump to one with a result)",
  "弹窗:看完 Esc 回到终端;同一排标签:文件和终端排在一起,点哪个看哪个":
    "Popup: press Esc to get back to the terminal. Tabs: files sit next to terminals in one tab row; click whichever you want to see",
  "弹窗": "Popup",
  "和终端同一排标签": "Tabs next to terminals",
  "主题": "Theme",
  "界面、代码、终端的配色;也可以按 Ctrl+K 再按 Ctrl+T 打开": "Colors for the interface, code and terminal; also opens with Ctrl+K then Ctrl+T",
  "选择主题…(上下键预览,回车确定,Esc 取消)": "Choose a theme… (arrows to preview, Enter to apply, Esc to cancel)",
  "没有匹配的主题": "No matching themes",
  "字体和字号": "Fonts and sizes",
  "恢复默认字体字号": "Reset fonts and sizes",
  "三处分开设:界面上的文字、代码窗、终端。左边选字体(可以从本机装的字体里挑,也可以直接输入名字,没装的会退回默认),右边调字号。":
    "Set separately for interface text, the code popup and the terminal. Pick a font on the left (an installed one or any name you type; missing fonts fall back to the default) and the size on the right.",
  "字体": "Font",
  "字号": "Size",
  "其他": "Other",
  "AI 接入(MCP)": "AI access (MCP)",
  "让 Claude Code 操作 Kelpad": "Let Claude Code drive Kelpad",
  "接上后 AI 能打开项目、开终端跑命令(比如在别的项目里另开一个 cc)、读终端屏幕;只能往它自己开的终端里输入。":
    "Once connected, the AI can open projects, open terminals and run commands in them (for example start a separate Claude Code in another project) and read terminal screens; it can only type into terminals it opened itself.",
  "服务地址 {url}": "Listening at {url}",
  "没起来:{error}": "Not running: {error}",
  "复制接入命令": "Copy setup command",
  "已复制,到终端里粘贴执行": "Copied; paste it into a terminal and run it",
  "界面文字": "Interface text",
  "按钮、目录树、标签页、弹窗里的字。字号会把整个界面一起放大缩小": "Text in buttons, the file tree, tabs and popups. The size scales the whole interface",
  "代码窗": "Code popup",
  "看代码、看 diff 时的字": "Text when viewing code and diffs",
  "终端里的字。建议用等宽字体,不然字会对不齐": "Text in terminals. Use a monospaced font, or columns won't line up",
  "保存设置失败": "Failed to save settings",
  "Git 远端参数、语言服务这些在 settings.json 里手写": "Git remote args and language servers are edited by hand in settings.json",
  "编辑 settings.json": "Edit settings.json",
  "默认({font})": "Default ({font})",
  "小一号": "Smaller",
  "大一号": "Larger",
  "本机没有叫这个的字体,照样能用:没装会退回默认": "No installed font has this name; it falls back to the default if missing",

  // Git:面板
  "这个文件夹不是 Git 仓库": "This folder isn't a Git repository",
  "已提交": "Committed",
  "提交失败": "Commit failed",
  "推送完成": "Pushed",
  "拉取完成": "Pulled",
  "抓取完成": "Fetched",
  "推送失败": "Push failed",
  "拉取失败": "Pull failed",
  "抓取失败": "Fetch failed",
  "切换 / 新建分支": "Switch / create branch",
  "拉取(只快进)": "Pull (fast-forward only)",
  ",落后 {n}": ", {n} behind",
  "推送": "Push",
  ",领先 {n}": ", {n} ahead",
  "抓取远端并刷新": "Fetch from remote",
  "提交信息(Ctrl+Enter 提交)": "Commit message (Ctrl+Enter to commit)",
  "提交 {n} 个已暂存的改动": "Commit {n} staged changes",
  "提交全部 {n} 个改动": "Commit all {n} changes",
  "没有要提交的改动": "Nothing to commit",
  "已暂存 {n}": "Staged {n}",
  "全部取消暂存": "Unstage all",
  "打开文件": "Open file",
  "取消暂存": "Unstage",
  "改动 {n}": "Changes {n}",
  "全部撤销": "Discard all",
  "全部暂存": "Stage all",
  "没有改动": "No changes",
  "撤销改动": "Discard changes",
  "暂存": "Stage",
  "历史": "History",
  "当前分支": "Current branch",
  "全部分支": "All branches",
  "还没有提交": "No commits yet",

  // Git:暂存、撤销
  "暂存失败": "Stage failed",
  "取消暂存失败": "Unstage failed",
  "撤销": "Discard",
  "确定撤销这些改动吗?撤销后找不回来。": "Discard these changes? This can't be undone.",
  "其中 {n} 个是新文件,会直接删掉。": "{n} of them are new files and will be deleted.",
  "已撤销": "Discarded",
  "撤销失败": "Discard failed",

  // Git:状态
  "已修改": "Modified",
  "新增": "Added",
  "已删除": "Deleted",
  "改名": "Renamed",
  "复制": "Copied",
  "未跟踪": "Untracked",
  "类型变化": "Type changed",
  "已暂存": "Staged",
  "未暂存": "Unstaged",
  "刚刚": "just now",
  "{n} 分钟前": "{n} min ago",
  "{n} 小时前": "{n} h ago",
  "{n} 天前": "{n} d ago",

  // Git:diff、提交详情、分支
  "新文件": "New file",
  "红色删掉的、绿色新加的": "Red removed, green added",
  "左边改动前,右边改动后": "Left before, right after",
  "上一处改动": "Previous change",
  "下一处改动": "Next change",
  "改成左右并排": "Side by side",
  "改成上下内联": "Inline",
  "二进制文件,不显示对比": "Binary file, no diff shown",
  "已复制": "Copied!",
  "复制提交号": "Copy hash",
  "这次提交没有改文件": "This commit changes no files",
  "读不到分支": "Couldn't read branches",
  "已新建并切到 {name}": "Created and switched to {name}",
  "已切到 {name}": "Switched to {name}",
  "新建分支失败": "Failed to create branch",
  "切换分支失败": "Failed to switch branch",
  "输入分支名过滤;回车切过去,没有就新建": "Type to filter; Enter switches, or creates the branch if missing",
  "新建分支": "Create branch",

  // Git:远端
  "远端仓库": "Remotes",
  "复制地址": "Copy URL",
  "在浏览器打开": "Open in browser",
  "拉取地址": "Fetch URL",
  "推送地址": "Push URL",
  "这个仓库还没有配置远端": "This repository has no remotes",
  "当前分支跟踪 {upstream}": "The current branch tracks {upstream}",
  "当前分支没有跟踪远端分支,第一次推送会推到 origin 并建立跟踪": "The current branch has no upstream; the first push goes to origin and sets it up",
};
