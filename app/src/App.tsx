// 整个窗口:左边项目列表 + 目录树,中间上面看代码、下面终端,右边 Git 面板,最底下状态栏。
// 每个项目各有一套打开的文件和终端,切项目只换显示,终端进程不停。
// 临时查看的东西(diff、提交详情、搜索)一律弹窗,主布局不动
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import {
  baseName,
  findDefinitions,
  lastSep,
  listShells,
  openWindow,
  pathIsDir,
  pathKey,
  relativePath,
  trimSep,
  revealInExplorer,
  startupFolder,
  takeHandoff,
  windowSync,
  type Entry,
  type Hit,
  type ShellInfo,
} from "./lib/api";
import type { CodeMenu, CodeSymbol, Place } from "./lib/symbols";
import { IS_MAC_APP, IS_TAURI, keyLabel, listen, modKey, setWindowTitle, WINDOW_LABEL } from "./lib/ipc";
import { FolderPicker } from "./components/FolderPicker";
import { AppWindow, ArrowLeft, Copy, CornerDownRight, FileText, FolderOpen, Search, SquareTerminal, X } from "lucide-react";
import { ContextMenu, type MenuItem } from "./components/ContextMenu";
import { absPath, gitDiscard, gitStage, gitUnstage, type Change } from "./lib/git";
import { emptyView, persistSoon, readPersisted, type Persisted, type Project, type ProjectView } from "./lib/state";
import { cancelMove, detachForMove } from "./lib/termRegistry";
import type { TermTab } from "./components/TerminalPane";
import type { ProjectTerms } from "./hooks/useTerminals";
import { applyAppearance, EMPTY as EMPTY_APPEARANCE, loadAppearance, saveAppearance, webFontsReady, type Appearance } from "./lib/appearance";
import { loadCustomThemes } from "./lib/themes";
import { ThemePicker } from "./components/ThemePicker";
import { useMcp } from "./hooks/useMcp";
import { useStatusLine } from "./hooks/useStatusLine";
import { SettingsModal } from "./components/SettingsModal";
import { t, useLang } from "./lib/i18n";
import { useGitStatus } from "./hooks/useGitStatus";
import { slotOf, useTerminals } from "./hooks/useTerminals";
import { useToasts } from "./hooks/useToasts";
import { moveItem } from "./hooks/ui";
import type { FileInfo, Jump } from "./components/CodeView";
import { CodeModal } from "./components/CodeModal";
import { DefinitionsModal } from "./components/DefinitionsModal";
import { FileTree } from "./components/FileTree";
import { BranchModal } from "./components/git/BranchModal";
import { CommitModal } from "./components/git/CommitModal";
import { RemoteModal } from "./components/git/RemoteModal";
import { DiffModal } from "./components/git/DiffModal";
import { GitPanel } from "./components/git/GitPanel";
import { Confirm } from "./components/Modal";
import { ProjectList } from "./components/ProjectList";
import { QuickOpen } from "./components/QuickOpen";
import { SearchModal } from "./components/SearchModal";
import { Splitter } from "./components/Splitter";
import { StatusBar } from "./components/StatusBar";
import { TerminalPane } from "./components/TerminalPane";
import { TerminalView } from "./components/TerminalView";
import { Toasts } from "./components/Toasts";
import { Welcome } from "./components/Welcome";

type ModalState =
  | { kind: "code" }
  | { kind: "diff"; change: Change }
  | { kind: "commit"; hash: string }
  | { kind: "branches" }
  | { kind: "remotes" }
  | { kind: "quickOpen" }
  /** from:从代码里点过来的(在搜那个名字),选了结果后能返回、关掉回到代码窗 */
  | { kind: "search"; query?: string; from?: Place }
  | { kind: "definitions"; symbol: CodeSymbol; hits: Hit[] }
  | { kind: "settings" }
  /** back:从设置里点进来的,选完回到设置 */
  | { kind: "theme"; back?: "settings" }
  | { kind: "folderPicker" }
  | { kind: "confirm"; title: string; message: React.ReactNode; confirmText: string; onConfirm: () => void }
  | null;

/** 代码里跳转最多记多少处能返回的 */
const MAX_TRAIL = 50;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 项目搬到新窗口时交过去的:项目、它打开的文件和目录、终端(带屏幕内容,进程不停) */
type Handoff = { project: Project; view: ProjectView; terms: ProjectTerms | null };

export function App() {
  // 语言一变整个界面重新渲染(各处 t() 现取当前语言)
  useLang();
  const [st, setSt] = useState<Persisted | null>(null);
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const modalRef = useRef<ModalState>(null);
  modalRef.current = modal;
  const [jump, setJump] = useState<{ path: string; jump: Jump } | null>(null);
  const [appearance, setAppearance] = useState<Appearance>(EMPTY_APPEARANCE);
  /** 打开的文件和终端排在同一排标签里(设置),不弹代码窗 */
  const tabsMode = appearance.codeLayout === "tabs";
  const tabsModeRef = useRef(tabsMode);
  tabsModeRef.current = tabsMode;
  const dragBase = useRef(0);
  const sidebarRef = useRef<HTMLElement>(null);

  const { toasts, toast, close: closeToast } = useToasts();
  const terms = useTerminals(shells);
  const termsRef = useRef(terms.terms);
  termsRef.current = terms.terms;

  useEffect(() => {
    // 终端要等打包的字体到了再建(见 webFontsReady),界面状态读到也先不放出来。
    // 别的窗口把项目搬过来开的这个窗口:收下项目和它的终端,切过去
    void Promise.all([readPersisted(), webFontsReady(), takeHandoff()]).then(([s, , raw]) => {
      const h = raw as Handoff | null;
      if (!h) return setSt(s);
      const p = h.project;
      if (h.terms) terms.adopt(p.id, h.terms);
      setSt({
        ...s,
        projects: s.projects.some((x) => x.id === p.id) ? s.projects : [...s.projects, p],
        activeId: p.id,
        views: { ...s.views, [p.id]: h.view },
      });
    });
    void listShells().then(setShells);
    // 自定义主题先读进来,设置里选的可能就是它
    void Promise.all([loadAppearance(), loadCustomThemes()]).then(([a]) => {
      applyAppearance(a);
      setAppearance(a);
    });
  }, []);

  useEffect(() => {
    if (st) persistSoon(st);
  }, [st]);

  const project = st?.projects.find((p) => p.id === st.activeId) ?? null;
  const root = project?.path ?? null;
  const view: ProjectView = (project && st?.views[project.id]) || emptyView();
  /** 「和终端同一排标签」时中间显示的文件(null = 显示终端) */
  const shownFile = tabsMode && view.fileShown && view.activeFile ? view.activeFile : null;
  const shownFileRef = useRef(shownFile);
  shownFileRef.current = shownFile;

  const git = useGitStatus(root);
  const statusLine = useStatusLine(root, project?.name ?? null, view.activeFile);

  /** AI 经 MCP 给终端标签标的状态:按项目汇总(画在项目名后面)、全局计数(状态栏)、第一个有结果的标签(状态栏点了跳过去) */
  const termMarks = useMemo(() => {
    const rank = { running: 1, done: 2, error: 3 } as const;
    const byProject: Record<string, "running" | "done" | "error"> = {};
    const counts = { running: 0, done: 0, error: 0 };
    let firstResult: { pid: string; id: number } | null = null;
    for (const [pid, pt] of Object.entries(terms.terms)) {
      for (const tab of pt.tabs) {
        const s = tab.status?.state;
        if (!s) continue;
        counts[s]++;
        if (!byProject[pid] || rank[s] > rank[byProject[pid]]) byProject[pid] = s;
        if (s !== "running" && !firstResult) firstResult = { pid, id: tab.id };
      }
    }
    return { byProject, counts, firstResult };
  }, [terms.terms]);

  const update = useCallback((fn: (s: Persisted) => Persisted) => setSt((s) => (s ? fn(s) : s)), []);

  const updateView = useCallback(
    (fn: (v: ProjectView) => ProjectView) =>
      update((s) => {
        if (!s.activeId) return s;
        return { ...s, views: { ...s.views, [s.activeId]: fn(s.views[s.activeId] ?? emptyView()) } };
      }),
    [update],
  );

  useEffect(() => {
    setWindowTitle(project ? `${project.name} — Kelpad` : "Kelpad");
  }, [project?.id, project?.name]);

  useEffect(() => {
    if (!view.activeFile) setFileInfo(null);
  }, [view.activeFile]);

  // 第一次切到某个项目时给它开一个终端
  useEffect(() => {
    if (!project || shells.length === 0 || terms.terms[project.id]) return;
    terms.open(project.id);
  }, [project?.id, shells, terms.terms, terms.open]);

  // ---------- 项目 ----------

  const stRef = useRef(st);
  stRef.current = st;
  /** 刚加、状态还没更新进来的项目(路径键 → id):AI 连着发两个调用时第二个也认得出来,不重复加 */
  const addedIds = useRef(new Map<string, string>());

  /**
   * 项目不在列表里就加上(activate = 顺便切过去),返回项目 id。
   * 选文件夹、拖进窗口、右键菜单「用 Kelpad 打开」、AI 经 MCP 打开都走这里
   */
  const ensureProject = useCallback(
    (raw: string, activate: boolean) => {
      const path = trimSep(raw);
      const key = pathKey(path);
      const id = stRef.current?.projects.find((p) => pathKey(p.path) === key)?.id ?? addedIds.current.get(key) ?? crypto.randomUUID();
      addedIds.current.set(key, id);
      update((s) => {
        const projects = s.projects.some((p) => p.id === id) ? s.projects : [...s.projects, { id, name: baseName(path), path }];
        return { ...s, projects, activeId: activate ? id : s.activeId };
      });
      return id;
    },
    [update],
  );

  const addProjectPath = useCallback((dir: string) => void ensureProject(dir, true), [ensureProject]);

  const addProject = useCallback(async () => {
    // 网页版选不了服务器上的文件夹,用自己的选择框
    if (!IS_TAURI) return setModal({ kind: "folderPicker" });
    const picked = await open({ directory: true, multiple: false, title: t("选择项目文件夹") });
    if (typeof picked === "string") addProjectPath(picked);
  }, [addProjectPath]);

  // 命令行带了文件夹(右键菜单「用 Kelpad 打开」)、或者已经开着时又被这样打开一次:加成项目。
  // 启动时带的只给主窗口(恢复出来的、后开的窗口别再加一遍);后来的由后端交给开着这个项目的窗口或最近用的窗口
  const loaded = !!st;
  useEffect(() => {
    if (!loaded || !IS_TAURI) return;
    if (WINDOW_LABEL === "main") void startupFolder().then((dir) => dir && addProjectPath(dir));
    return listen<string>("open-folder", addProjectPath);
  }, [loaded, addProjectPath]);

  // 别的窗口关掉了:它的项目回到这个窗口(终端已经跟着那个窗口结束了)
  useEffect(() => {
    if (!loaded || !IS_TAURI) return;
    return listen<Project[]>("projects-returned", (ps) => ps.forEach((p) => ensureProject(p.path, false)));
  }, [loaded, ensureProject]);

  // 别的窗口改了字体、主题:跟着换
  useEffect(
    () =>
      listen<Appearance>("appearance-changed", (a) => {
        applyAppearance(a);
        setAppearance(a);
      }),
    [],
  );

  // 告诉后端这个窗口有哪些项目、终端(AI 经 MCP 的调用、「用 Kelpad 打开」按它找窗口)。
  // 终端标题一直在变,按编号串比较,只在开关终端时同步
  const projectPaths = st?.projects.map((p) => p.path).join("\n") ?? "";
  const terminalIds = Object.values(terms.terms)
    .flatMap((x) => x.tabs.map((tab) => tab.id))
    .join(",");
  useEffect(() => {
    if (!loaded || !IS_TAURI) return;
    void windowSync(projectPaths ? projectPaths.split("\n") : [], terminalIds ? terminalIds.split(",").map(Number) : []).catch(() => {});
  }, [loaded, projectPaths, terminalIds]);

  const [treeMenu, setTreeMenu] = useState<{ entry: Entry; x: number; y: number } | null>(null);
  const openTreeMenu = useCallback((entry: Entry, x: number, y: number) => setTreeMenu({ entry, x, y }), []);
  const revealLabel = IS_MAC_APP ? t("在访达中显示") : t("在资源管理器中显示");

  // 拖文件夹进窗口加成项目,拖文件进来在代码窗里打开
  const [dropping, setDropping] = useState(false);
  const openFileRef = useRef<(path: string) => void>(() => {});
  useEffect(() => {
    // 网页版拖进来的是浏览器这台电脑上的文件,服务器上没有,不接
    if (!loaded || !IS_TAURI) return;
    const un = getCurrentWebview().onDragDropEvent(async ({ payload }) => {
      if (payload.type === "enter" || payload.type === "over") {
        setDropping(true);
        return;
      }
      setDropping(false);
      if (payload.type !== "drop") return;
      for (const path of payload.paths) {
        if (await pathIsDir(path)) addProjectPath(path);
        else openFileRef.current(path);
      }
    });
    return () => void un.then((f) => f());
  }, [loaded, addProjectPath]);

  /** 项目列表拖动排序 */
  const moveProject = useCallback(
    (from: number, to: number) =>
      update((s) => ({ ...s, projects: moveItem(s.projects, from, to) })),
    [update],
  );

  const removeProject = useCallback(
    (id: string) => {
      for (const [key, pid] of addedIds.current) if (pid === id) addedIds.current.delete(key);
      update((s) => {
        const projects = s.projects.filter((p) => p.id !== id);
        const views = { ...s.views };
        delete views[id];
        const activeId = s.activeId === id ? (projects[0]?.id ?? null) : s.activeId;
        return { ...s, projects, views, activeId };
      });
      // 去掉它的终端(组件卸载时结束进程;搬到别的窗口的不结束)
      terms.drop(id);
    },
    [update, terms.drop],
  );

  /**
   * 把项目搬到一个新窗口:终端先在后端挂起(进程不停、输出攒着),带上屏幕内容交给新窗口,新窗口画上屏幕再接上;
   * 这边把项目从列表里去掉。开窗口失败就把终端接回来
   */
  const moveToNewWindow = useCallback(
    async (pid: string) => {
      const s = stRef.current;
      const p = s?.projects.find((x) => x.id === pid);
      if (!s || !p) return;
      const pt = termsRef.current[pid];
      const tabs: TermTab[] = [];
      try {
        for (const tab of pt?.tabs ?? []) {
          const moved = await detachForMove(tab.id);
          tabs.push(moved ? { ...tab, moved } : tab);
        }
        const handoff: Handoff = { project: p, view: s.views[pid] ?? emptyView(), terms: pt && tabs.length > 0 ? { ...pt, tabs } : null };
        await openWindow(handoff);
      } catch (e) {
        // 哪一步出错都把已经挂起的终端接回来(挂起了一半也算)
        for (const tab of pt?.tabs ?? []) cancelMove(tab.id);
        toast("error", t("移到新窗口失败"), String(e));
        return;
      }
      removeProject(pid);
    },
    [removeProject, toast],
  );

  const newWindow = useCallback(() => void openWindow().catch((e) => toast("error", t("开新窗口失败"), String(e))), [toast]);
  const [projectMenu, setProjectMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  // ---------- 文件 ----------

  /** 打开文件 = 加进代码窗的标签并弹出代码窗;设置成「和终端同一排标签」时不弹窗,中间换成显示这个文件 */
  const openFile = useCallback(
    (path: string) => {
      updateView((v) => ({
        ...v,
        openFiles: v.openFiles.includes(path) ? v.openFiles : [...v.openFiles, path],
        activeFile: path,
        fileShown: true,
      }));
      if (!tabsModeRef.current) setModal({ kind: "code" });
    },
    [updateView],
  );

  openFileRef.current = openFile;

  /** 打开文件并跳到某一行(搜索结果、AI 经 MCP 打开用) */
  const openAt = useCallback(
    (path: string, line: number, col: number) => {
      openFile(path);
      setJump({ path, jump: { line, col, nonce: Date.now() } });
    },
    [openFile],
  );

  /** 代码里跳走之前在哪(按项目分开,Alt+← 一处处退回去) */
  const trail = useRef(new Map<string, Place[]>());
  /** 又点了别的名字,前面那次找定义的结果就不要了 */
  const gotoSeq = useRef(0);
  const [codeMenu, setCodeMenu] = useState<CodeMenu | null>(null);

  const openRel = useCallback((rel: string) => root && openFile(absPath(root, rel)), [root, openFile]);

  // AI 经 MCP 操作 Kelpad:开项目、开终端、读屏幕(工具定义在 core/src/mcp.rs)
  useMcp({
    projects: st?.projects ?? [],
    activeId: st?.activeId ?? null,
    ensureProject,
    openAt,
    terms: terms.terms,
    openTerminal: (pid, label) => terms.open(pid, undefined, undefined, label),
    closeTerminal: terms.close,
    setTerminalStatus: (pid, id, status) => terms.update(pid, id, { status }),
  });

  const closeFile = useCallback(
    (path: string) =>
      updateView((v) => {
        const idx = v.openFiles.indexOf(path);
        const openFiles = v.openFiles.filter((f) => f !== path);
        const activeFile = v.activeFile === path ? (openFiles[Math.min(idx, openFiles.length - 1)] ?? null) : v.activeFile;
        return { ...v, openFiles, activeFile };
      }),
    [updateView],
  );

  const moveFile = useCallback(
    (from: number, to: number) => updateView((v) => ({ ...v, openFiles: moveItem(v.openFiles, from, to) })),
    [updateView],
  );

  // 代码窗里最后一个文件关掉了,代码窗也收起来;设置改成「和终端同一排标签」时弹着的代码窗也收起来(文件进了标签)
  useEffect(() => {
    if (modal?.kind === "code" && (view.openFiles.length === 0 || tabsMode)) setModal(null);
  }, [modal?.kind, view.openFiles.length, tabsMode]);

  /** 「和终端同一排标签」时:点终端标签、开新终端、分屏,中间换回终端 */
  const showTerminal = useCallback(() => updateView((v) => (v.fileShown ? { ...v, fileShown: false } : v)), [updateView]);

  const toggleDir = useCallback(
    (path: string) =>
      updateView((v) => ({
        ...v,
        expanded: v.expanded.includes(path) ? v.expanded.filter((d) => d !== path) : [...v.expanded, path],
      })),
    [updateView],
  );

  // ---------- Git 操作(面板和 diff 弹窗共用) ----------

  const toggleGit = useCallback(() => update((s) => ({ ...s, gitOpen: !s.gitOpen })), [update]);

  /** 跑一个 git 操作,失败弹提示,完了刷新状态 */
  const runGit = useCallback(
    async (failTitle: string, op: (root: string) => Promise<unknown>) => {
      if (!root) return;
      try {
        await op(root);
      } catch (e) {
        toast("error", failTitle, String(e));
      }
      git.refresh();
    },
    [root, toast, git.refresh],
  );

  const stage = useCallback(
    (changes: Change[]) => runGit(t("暂存失败"), (r) => gitStage(r, changes.map((c) => c.path))),
    [runGit],
  );

  const unstage = useCallback(
    (changes: Change[]) => runGit(t("取消暂存失败"), (r) => gitUnstage(r, changes.map((c) => c.path))),
    [runGit],
  );

  const discard = useCallback(
    (changes: Change[]) => {
      if (!root) return;
      const untracked = changes.filter((c) => c.untracked).map((c) => c.path);
      const tracked = changes.filter((c) => !c.untracked).map((c) => c.path);
      const what = changes.length === 1 ? changes[0].path : t("{n} 个文件", { n: changes.length });
      setModal({
        kind: "confirm",
        title: t("撤销改动"),
        confirmText: t("撤销"),
        message: (
          <>
            <p>{t("确定撤销这些改动吗?撤销后找不回来。")}</p>
            <p>
              <b>{what}</b>
            </p>
            {untracked.length > 0 && <p className="error-text">{t("其中 {n} 个是新文件,会直接删掉。", { n: untracked.length })}</p>}
          </>
        ),
        onConfirm: async () => {
          try {
            await gitDiscard(root, tracked, untracked);
            toast("ok", t("已撤销"), what);
          } catch (e) {
            toast("error", t("撤销失败"), String(e));
          }
          git.refresh();
        },
      });
    },
    [root, toast, git.refresh],
  );

  // ---------- 快捷键 ----------

  const termState = project ? terms.terms[project.id] : undefined;

  /** 上一次按 Ctrl+K 的时刻(Ctrl+K Ctrl+T 两段快捷键) */
  const chordAt = useRef(0);

  useEffect(() => {
    // 捕获阶段先拦,xterm 就收不到这些组合键
    const onKey = (e: KeyboardEvent) => {
      // 按物理键位认:中文输入法开着时 e.key 可能是「Process」或全角「,」,Ctrl+, 就认不出来
      const key = e.code.startsWith("Key") ? e.code.slice(3).toLowerCase() : e.code === "Comma" ? "," : e.key.toLowerCase();
      const inTerminal = (document.activeElement as HTMLElement | null)?.closest(".terminal-host") != null;
      const take = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // Mac 桌面版认 Cmd(下面写的 Ctrl 都是指它);Mac 上的 Ctrl 留给终端
      const mod = modKey(e);
      if (mod && e.shiftKey && key === "t" && project) {
        take();
        showTerminal();
        terms.open(project.id);
        return;
      }
      if (mod &&e.shiftKey && key === "f" && project) {
        take();
        setModal({ kind: "search" });
        return;
      }
      // 新窗口(桌面版):每个窗口一组项目
      if (mod && e.shiftKey && key === "n" && IS_TAURI) {
        take();
        newWindow();
        return;
      }
      if (mod &&e.shiftKey && key === "g") {
        take();
        toggleGit();
        return;
      }
      if (mod &&!e.shiftKey && key === ",") {
        take();
        setModal({ kind: "settings" });
        return;
      }
      // Ctrl+K Ctrl+T 选主题(和 Zed、VS Code 一样)。Ctrl+K 本身不拦,照常发给终端(shell 里是删到行尾)
      if (mod &&!e.shiftKey && key === "k") {
        chordAt.current = Date.now();
        return;
      }
      if (mod &&!e.shiftKey && key === "t" && Date.now() - chordAt.current < 1500) {
        take();
        chordAt.current = 0;
        setModal({ kind: "theme" });
        return;
      }
      if (mod &&!e.shiftKey && key === "p" && project) {
        take();
        setModal({ kind: "quickOpen" });
        return;
      }
      // 代码窗开着时 Ctrl+W 关当前文件;没开时不拦(终端里 Ctrl+W 是删一个词)
      if (mod &&!e.shiftKey && key === "w" && (modal?.kind === "code" || (shownFile && !modal))) {
        take();
        if (view.activeFile) closeFile(view.activeFile);
        return;
      }
      // 网页刷新会把所有终端的界面丢掉、后端进程却还在,禁掉
      if (e.key === "F5" || (mod && !e.shiftKey && key === "r" && !inTerminal)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [project, terms.open, closeFile, view.activeFile, update, modal?.kind, shownFile, showTerminal, newWindow]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  if (!st) return <div className="app loading" />;

  // 关掉弹窗后焦点回到终端,接着敲命令不用再点一下;
  // 紧接着又开了别的弹窗(先关搜索再开代码窗)就不抢,不然在代码窗里打的字会跑进后面的终端
  const closeModal = () => {
    setModal(null);
    requestAnimationFrame(() => {
      // 紧接着又开了弹窗、或者中间显示的是文件(「和终端同一排标签」,代码自己拿焦点)就不抢
      if (modalRef.current || shownFileRef.current) return;
      document.querySelector<HTMLTextAreaElement>(".terminal-host:not(.slot-hidden) .xterm-helper-textarea")?.focus();
    });
  };
  const toastError = (title: string, detail: string) => toast("error", title, detail);

  // ---------- 代码里跳转 ----------

  /** 从代码里打开的弹窗(定义列表、搜名字)关掉:回到代码窗,不是回终端 */
  const backToCode = () => (tabsMode ? closeModal() : setModal({ kind: "code" }));

  const jumpFrom = (from: Place, to: Place) => {
    if (!project) return;
    trail.current.set(project.id, [...(trail.current.get(project.id) ?? []), from].slice(-MAX_TRAIL));
    if (modal && modal.kind !== "code") closeModal();
    openAt(to.path, to.line, to.col);
  };

  const goBack = () => {
    const last = project && trail.current.get(project.id)?.pop();
    if (last) openAt(last.path, last.line, last.col);
  };

  const searchName = (query: string, from: Place) => setModal({ kind: "search", query, from });

  /** 一处直接跳,几处列出来选,一处都没有(点的就是定义、库里的、认不了的语言)改成全项目搜这个名字 */
  const gotoDefinition = async (symbol: CodeSymbol) => {
    if (!project) return;
    const seq = ++gotoSeq.current;
    try {
      const hits = await findDefinitions(project.path, symbol);
      // 等的时候又点了别的、切了项目、关了代码窗:不跳
      const inCode = tabsModeRef.current ? shownFileRef.current !== null && !modalRef.current : modalRef.current?.kind === "code";
      if (seq !== gotoSeq.current || stRef.current?.activeId !== project.id || !inCode) return;
      if (hits.length === 1) return jumpFrom(symbol, hits[0]);
      if (hits.length > 1) return setModal({ kind: "definitions", symbol, hits });
      // 全项目搜索至少要两个字
      if (symbol.name.length < 2) return toast("info", t("没找到「{name}」的定义", { name: symbol.name }));
      searchName(symbol.name, symbol);
    } catch (e) {
      toastError(t("找定义失败"), String(e));
    }
  };

  const codeMenuItems = ({ symbol, selected }: CodeMenu): MenuItem[] => {
    const items: MenuItem[] = [];
    if (symbol) {
      items.push({ label: t("跳到定义"), hint: "F12", icon: <CornerDownRight size={14} />, onClick: () => void gotoDefinition(symbol) });
      const { name } = symbol;
      if (name.length >= 2) {
        const short = name.length > 30 ? `${name.slice(0, 30)}…` : name;
        items.push({ label: t("全项目搜索「{name}」", { name: short }), icon: <Search size={14} />, onClick: () => searchName(name, symbol) });
      }
    }
    if (project && trail.current.get(project.id)?.length) {
      items.push({ label: t("返回上一处"), hint: "Alt+←", icon: <ArrowLeft size={14} />, onClick: goBack });
    }
    if (selected) {
      if (items.length > 0) items.push("separator");
      items.push({ label: t("复制"), hint: keyLabel("Ctrl+C"), icon: <Copy size={14} />, onClick: () => void navigator.clipboard.writeText(selected) });
    }
    return items;
  };

  const codeNav = {
    onGoto: (s: CodeSymbol) => void gotoDefinition(s),
    onBack: goBack,
    // 点在空白处、又没有能返回的:没东西可列就不弹
    onMenu: (m: CodeMenu) => setCodeMenu(codeMenuItems(m).length > 0 ? m : null),
  };

  /** 代码窗:弹窗模式挂在最外层,「和终端同一排标签」时嵌在终端区域里 */
  const codeArea = (inline: boolean) =>
    project && (
      <CodeModal
        key={project.id}
        inline={inline}
        open={inline ? shownFile !== null : modal?.kind === "code"}
        root={project.path}
        openFiles={view.openFiles}
        activeFile={view.activeFile}
        jump={jump}
        onActivate={(path) => updateView((v) => ({ ...v, activeFile: path }))}
        onCloseFile={closeFile}
        onMoveFile={moveFile}
        onOpenFile={openFile}
        onHide={closeModal}
        onInfo={setFileInfo}
        nav={codeNav}
      />
    );

  return (
    <div className="app">
      <div className="main">
        <aside className="sidebar" style={{ width: st.sidebarWidth }} ref={sidebarRef}>
          <ProjectList
            height={project ? st.projectsHeight : null}
            projects={st.projects}
            activeId={st.activeId}
            onSelect={(id) => update((s) => ({ ...s, activeId: id }))}
            onAdd={addProject}
            onRemove={removeProject}
            onMove={moveProject}
            onMenu={(id, x, y) => setProjectMenu({ id, x, y })}
            onNewWindow={IS_TAURI ? newWindow : undefined}
            marks={termMarks.byProject}
          />
          {project && (
            <Splitter
              horizontal
              onStart={() => {
                // 没拖过时高度是按内容撑开的,从现在实际的高度开始拖
                const el = sidebarRef.current?.querySelector<HTMLElement>(".projects");
                dragBase.current = el?.offsetHeight ?? 200;
              }}
              onDrag={(d) => {
                const total = sidebarRef.current?.clientHeight ?? 600;
                update((s) => ({ ...s, projectsHeight: clamp(dragBase.current + d, 60, total - 120) }));
              }}
            />
          )}
          {project && (
            <FileTree
              root={project.path}
              rootName={project.name}
              expanded={view.expanded}
              activeFile={view.activeFile}
              gitMarks={git.marks}
              gitDirs={git.dirs}
              onToggle={toggleDir}
              onOpen={openFile}
              onMenu={openTreeMenu}
            />
          )}
        </aside>
        <Splitter
          onStart={() => (dragBase.current = st.sidebarWidth)}
          onDrag={(d) => update((s) => ({ ...s, sidebarWidth: clamp(dragBase.current + d, 180, 640) }))}
        />
        <div className="center">
          {!project && <Welcome onAdd={addProject} />}
          {/* 终端占满中间;终端区一直挂着(没项目时藏起来),里面所有项目的终端都在,只显示当前这个 */}
          <div className="terminal-wrap" style={{ flex: 1, display: project ? "flex" : "none" }}>
            <TerminalPane
              tabs={termState?.tabs ?? []}
              activeId={termState?.active ?? null}
              splitId={termState?.split ?? null}
              focusedId={termState?.focused ?? null}
              shells={shells}
              onActivate={(id) => {
                if (!project) return;
                showTerminal();
                terms.activate(project.id, id);
                // 点开看过了:「完成 / 出错」的标记清掉(「进行中」留着)
                if (termState?.tabs.find((x) => x.id === id)?.status?.state !== "running") terms.update(project.id, id, { status: undefined });
              }}
              onNew={(shell) => {
                if (!project) return;
                showTerminal();
                terms.open(project.id, shell);
              }}
              onClose={(id) => project && terms.close(project.id, id)}
              onMoveTab={(from, to) => project && terms.move(project.id, from, to)}
              onMoveFile={moveFile}
              onToggleSplit={() => {
                if (!project) return;
                showTerminal();
                terms.toggleSplit(project.id);
              }}
              files={
                tabsMode && project
                  ? view.openFiles.map((path) => ({
                      path,
                      name: baseName(path),
                      title: relativePath(project.path, path),
                    }))
                  : undefined
              }
              shownFile={shownFile}
              onShowFile={(path) => updateView((v) => ({ ...v, activeFile: path, fileShown: true }))}
              onCloseFile={closeFile}
              splitRatio={st.termSplit}
              onSplitRatio={(r) => update((s) => ({ ...s, termSplit: r }))}
            >
              {Object.entries(terms.terms).flatMap(([pid, pt]) => {
                const owner = st.projects.find((p) => p.id === pid);
                if (!owner) return [];
                // 按编号固定顺序挂,拖标签换位置时终端不在页面里挪
                return [...pt.tabs].sort((a, b) => a.id - b.id).map((tab) => (
                  <TerminalView
                    key={tab.id}
                    id={tab.id}
                    shell={tab.shell}
                    cwd={tab.cwd ?? owner.path}
                    slot={slotOf(pt, tab.id, pid === st.activeId)}
                    moved={tab.moved}
                    // 正常退出(敲了 exit)直接关掉标签,出错退出留着让人看输出
                    onExit={(code) => (code === 0 ? terms.close(pid, tab.id) : terms.update(pid, tab.id, { exited: true }))}
                    onTitle={(title) => terms.update(pid, tab.id, { title })}
                    onFocus={() => terms.focus(pid, tab.id)}
                  />
                ));
              })}
              {/* 「和终端同一排标签」:代码嵌在这里盖住终端(终端照常挂着不动) */}
              {project && tabsMode && codeArea(true)}
            </TerminalPane>
          </div>
        </div>
        {project && st.gitOpen && (
          <>
            <Splitter
              onStart={() => (dragBase.current = st.gitWidth)}
              onDrag={(d) => update((s) => ({ ...s, gitWidth: clamp(dragBase.current - d, 240, 720) }))}
            />
            <aside className="git-side" style={{ width: st.gitWidth }}>
              <GitPanel
                // 每个项目一份:切项目时写了一半的提交信息、历史列表不串到别的项目
                key={project.id}
                root={project.path}
                status={git.status}
                refresh={git.refresh}
                onOpenChange={(change) => setModal({ kind: "diff", change })}
                onOpenCommit={(hash) => setModal({ kind: "commit", hash })}
                onBranches={() => setModal({ kind: "branches" })}
                onRemotes={() => setModal({ kind: "remotes" })}
                onStage={stage}
                onUnstage={unstage}
                onDiscard={discard}
                onOpenFile={openRel}
                toast={toast}
                historyAll={st.historyAll}
                setHistoryAll={(v) => update((s) => ({ ...s, historyAll: v }))}
                changesHeight={st.changesHeight}
                setChangesHeight={(h) => update((s) => ({ ...s, changesHeight: h }))}
              />
            </aside>
          </>
        )}
      </div>
      <StatusBar
        custom={statusLine}
        tasks={termMarks.counts}
        onTasks={() => {
          // 跳到第一个有结果(完成 / 出错)的终端:切项目、切标签,看过了就把标记清掉
          const r = termMarks.firstResult;
          if (!r) return;
          update((s) => ({ ...s, activeId: r.pid, views: { ...s.views, [r.pid]: { ...(s.views[r.pid] ?? emptyView()), fileShown: false } } }));
          terms.activate(r.pid, r.id);
          terms.update(r.pid, r.id, { status: undefined });
        }}
        path={project?.path ?? null}
        git={git.status}
        file={(modal?.kind === "code" || shownFile) && view.activeFile ? fileInfo : null}
        gitOpen={st.gitOpen}
        onBranches={() => setModal({ kind: "branches" })}
        onToggleGit={toggleGit}
        onSettings={() => setModal({ kind: "settings" })}
      />

      {/* 代码窗一直挂着,关掉只是藏起来 */}
      {project && !tabsMode && codeArea(false)}
      {project && modal?.kind === "diff" && (
        <DiffModal
          root={project.path}
          change={modal.change}
          onClose={closeModal}
          onStage={(c) => void stage([c]).then(closeModal)}
          onUnstage={(c) => void unstage([c]).then(closeModal)}
          onDiscard={(c) => discard([c])}
          onOpenFile={(rel) => {
            closeModal();
            openRel(rel);
          }}
        />
      )}
      {project && modal?.kind === "commit" && (
        <CommitModal
          root={project.path}
          hash={modal.hash}
          onClose={closeModal}
          filesWidth={st.commitFilesWidth}
          setFilesWidth={(w) => update((s) => ({ ...s, commitFilesWidth: w }))}
        />
      )}
      {project && modal?.kind === "branches" && (
        <BranchModal
          root={project.path}
          onClose={closeModal}
          onDone={(msg) => {
            toast("ok", msg);
            git.refresh();
          }}
          onError={toastError}
        />
      )}
      {project && modal?.kind === "remotes" && (
        <RemoteModal root={project.path} upstream={git.status?.upstream ?? null} onError={toastError} onClose={closeModal} />
      )}
      {project && modal?.kind === "quickOpen" && <QuickOpen root={project.path} onOpen={openRel} onClose={closeModal} />}
      {project && modal?.kind === "search" && (
        <SearchModal
          root={project.path}
          initial={modal.query ?? ""}
          onOpen={(rel, line, col) => {
            const path = absPath(project.path, rel);
            if (modal.from) return jumpFrom(modal.from, { path, line, col });
            closeModal();
            openAt(path, line, col);
          }}
          onClose={modal.from ? backToCode : closeModal}
        />
      )}
      {project && modal?.kind === "definitions" && (
        <DefinitionsModal
          root={project.path}
          name={modal.symbol.name}
          hits={modal.hits}
          onOpen={(h) => jumpFrom(modal.symbol, h)}
          onClose={backToCode}
        />
      )}
      {modal?.kind === "folderPicker" && (
        <FolderPicker
          onPick={(dir) => {
            closeModal();
            addProjectPath(dir);
          }}
          onClose={closeModal}
        />
      )}
      {modal?.kind === "settings" && (
        <SettingsModal
          initial={appearance}
          onChange={setAppearance}
          onError={toastError}
          onPickTheme={() => setModal({ kind: "theme", back: "settings" })}
          onClose={closeModal}
        />
      )}
      {modal?.kind === "theme" && (
        <ThemePicker
          current={appearance.theme}
          onPick={(id) => {
            const next = { ...appearance, theme: id };
            setAppearance(next);
            applyAppearance(next);
            saveAppearance(next).catch((e) => toastError(t("保存设置失败"), String(e)));
          }}
          onClose={() => (modal.back === "settings" ? setModal({ kind: "settings" }) : closeModal())}
        />
      )}
      {modal?.kind === "confirm" && (
        <Confirm
          title={modal.title}
          message={modal.message}
          confirmText={modal.confirmText}
          danger
          onConfirm={modal.onConfirm}
          onClose={closeModal}
        />
      )}
      <Toasts toasts={toasts} onClose={closeToast} />
      {projectMenu && (
        <ContextMenu
          x={projectMenu.x}
          y={projectMenu.y}
          onClose={() => setProjectMenu(null)}
          items={[
            ...(IS_TAURI
              ? [{ label: t("移到新窗口"), icon: <AppWindow size={14} />, onClick: () => void moveToNewWindow(projectMenu.id) }]
              : []),
            { label: t("从列表移除"), icon: <X size={14} />, onClick: () => removeProject(projectMenu.id) },
          ]}
        />
      )}
      {codeMenu && <ContextMenu x={codeMenu.x} y={codeMenu.y} onClose={() => setCodeMenu(null)} items={codeMenuItems(codeMenu)} />}
      {project && treeMenu && (
        <ContextMenu
          x={treeMenu.x}
          y={treeMenu.y}
          onClose={() => setTreeMenu(null)}
          items={[
            ...(treeMenu.entry.dir
              ? []
              : [{ label: t("打开"), icon: <FileText size={14} />, onClick: () => openFile(treeMenu.entry.path) }, "separator" as const]),
            { label: t("复制路径"), icon: <Copy size={14} />, onClick: () => void navigator.clipboard.writeText(treeMenu.entry.path) },
            {
              label: t("复制相对路径"),
              icon: <Copy size={14} />,
              onClick: () => void navigator.clipboard.writeText(relativePath(project.path, treeMenu.entry.path).replace(/\\/g, "/")),
            },
            "separator",
            ...(IS_TAURI
              ? [
                  {
                    label: revealLabel,
                    icon: <FolderOpen size={14} />,
                    onClick: () => void revealInExplorer(treeMenu.entry.path).catch((e) => toast("error", revealLabel, String(e))),
                  },
                ]
              : []),
            {
              label: t("在这里开终端"),
              icon: <SquareTerminal size={14} />,
              onClick: () => {
                const p = treeMenu.entry.path;
                const dir = treeMenu.entry.dir ? p : p.slice(0, lastSep(p));
                terms.open(project.id, undefined, dir);
              },
            },
          ]}
        />
      )}
      {dropping && (
        <div className="drop-overlay">
          <div className="drop-hint">{t("松开:文件夹加成项目,文件在代码窗里打开")}</div>
        </div>
      )}
    </div>
  );
}
