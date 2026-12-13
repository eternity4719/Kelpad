// 整个窗口:左边项目列表 + 目录树,中间上面看代码、下面终端,最底下状态栏。
// 每个项目各有一套打开的文件和终端,切项目只换显示,终端进程不停
import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { baseName, gitBranch, listShells, type ShellInfo } from "./lib/api";
import { emptyView, persistSoon, readPersisted, type Persisted, type ProjectView } from "./lib/state";
import type { FileInfo } from "./components/CodeView";
import { EditorPane } from "./components/EditorPane";
import { FileTree } from "./components/FileTree";
import { ProjectList } from "./components/ProjectList";
import { Splitter } from "./components/Splitter";
import { StatusBar } from "./components/StatusBar";
import { TerminalPane, type TermTab } from "./components/TerminalPane";
import { TerminalView } from "./components/TerminalView";
import { Welcome } from "./components/Welcome";

type ProjectTerms = { tabs: TermTab[]; active: number | null };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function App() {
  const [st, setSt] = useState<Persisted | null>(null);
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [terms, setTerms] = useState<Record<string, ProjectTerms>>({});
  const [branch, setBranch] = useState<string | null>(null);
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const nextTermId = useRef(1);
  const centerRef = useRef<HTMLDivElement>(null);
  const dragBase = useRef(0);

  useEffect(() => {
    void readPersisted().then(setSt);
    void listShells().then(setShells);
  }, []);

  useEffect(() => {
    if (st) persistSoon(st);
  }, [st]);

  const project = st?.projects.find((p) => p.id === st.activeId) ?? null;
  const view: ProjectView = (project && st?.views[project.id]) || emptyView();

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
    void getCurrentWindow().setTitle(project ? `${project.name} — Kelpad` : "Kelpad");
  }, [project?.id, project?.name]);

  // 分支名直接读 .git/HEAD,很便宜,隔几秒读一次(终端里 git checkout 了能跟上)
  useEffect(() => {
    setBranch(null);
    if (!project) return;
    const read = () => void gitBranch(project.path).then(setBranch);
    read();
    const timer = window.setInterval(read, 3000);
    return () => window.clearInterval(timer);
  }, [project?.path]);

  useEffect(() => {
    if (!view.activeFile) setFileInfo(null);
  }, [view.activeFile]);

  // ---------- 终端 ----------

  const newTerminal = useCallback(
    (shellId?: string) => {
      if (!st?.activeId || shells.length === 0) return;
      const pid = st.activeId;
      const shell = shells.find((s) => s.id === shellId) ?? shells[0];
      const id = nextTermId.current++;
      setTerms((prev) => {
        const cur = prev[pid] ?? { tabs: [], active: null };
        return { ...prev, [pid]: { tabs: [...cur.tabs, { id, shell: shell.id, label: shell.label }], active: id } };
      });
    },
    [st?.activeId, shells],
  );

  const closeTerminal = useCallback((pid: string, id: number) => {
    setTerms((prev) => {
      const cur = prev[pid];
      if (!cur) return prev;
      const idx = cur.tabs.findIndex((t) => t.id === id);
      const tabs = cur.tabs.filter((t) => t.id !== id);
      const active = cur.active === id ? (tabs[Math.min(idx, tabs.length - 1)]?.id ?? null) : cur.active;
      return { ...prev, [pid]: { tabs, active } };
    });
  }, []);

  const patchTerminal = useCallback((pid: string, id: number, patch: Partial<TermTab>) => {
    setTerms((prev) => {
      const cur = prev[pid];
      if (!cur) return prev;
      return { ...prev, [pid]: { ...cur, tabs: cur.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) } };
    });
  }, []);

  // 第一次切到某个项目时给它开一个终端
  useEffect(() => {
    if (!project || shells.length === 0 || terms[project.id]) return;
    newTerminal();
  }, [project?.id, shells, terms, newTerminal]);

  // ---------- 项目 ----------

  const addProject = useCallback(async () => {
    const picked = await open({ directory: true, multiple: false, title: "选择项目文件夹" });
    if (typeof picked !== "string") return;
    update((s) => {
      const existing = s.projects.find((p) => p.path.toLowerCase() === picked.toLowerCase());
      if (existing) return { ...s, activeId: existing.id };
      const p = { id: crypto.randomUUID(), name: baseName(picked), path: picked };
      return { ...s, projects: [...s.projects, p], activeId: p.id };
    });
  }, [update]);

  const removeProject = useCallback(
    (id: string) => {
      update((s) => {
        const projects = s.projects.filter((p) => p.id !== id);
        const views = { ...s.views };
        delete views[id];
        const activeId = s.activeId === id ? (projects[0]?.id ?? null) : s.activeId;
        return { ...s, projects, views, activeId };
      });
      // 去掉它的终端,组件卸载时会结束进程
      setTerms((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    [update],
  );

  // ---------- 文件 ----------

  const openFile = useCallback(
    (path: string) =>
      updateView((v) => ({
        ...v,
        openFiles: v.openFiles.includes(path) ? v.openFiles : [...v.openFiles, path],
        activeFile: path,
      })),
    [updateView],
  );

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

  const toggleDir = useCallback(
    (path: string) =>
      updateView((v) => ({
        ...v,
        expanded: v.expanded.includes(path) ? v.expanded.filter((d) => d !== path) : [...v.expanded, path],
      })),
    [updateView],
  );

  // ---------- 快捷键 ----------

  useEffect(() => {
    // 捕获阶段先拦,xterm 就收不到这些组合键
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const inTerminal = (document.activeElement as HTMLElement | null)?.closest(".terminal-host") != null;
      if (e.ctrlKey && e.shiftKey && key === "t") {
        e.preventDefault();
        e.stopPropagation();
        newTerminal();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && key === "w" && !inTerminal) {
        e.preventDefault();
        if (view.activeFile) closeFile(view.activeFile);
        return;
      }
      // 网页刷新会把所有终端的界面丢掉、后端进程却还在,禁掉
      if (e.key === "F5" || (e.ctrlKey && !e.shiftKey && key === "r" && !inTerminal)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [newTerminal, closeFile, view.activeFile]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  if (!st) return <div className="app loading" />;

  const projectTerms = project ? terms[project.id] : undefined;

  return (
    <div className="app">
      <div className="main">
        <aside className="sidebar" style={{ width: st.sidebarWidth }}>
          <ProjectList
            projects={st.projects}
            activeId={st.activeId}
            onSelect={(id) => update((s) => ({ ...s, activeId: id }))}
            onAdd={addProject}
            onRemove={removeProject}
          />
          {project && (
            <FileTree
              root={project.path}
              rootName={project.name}
              expanded={view.expanded}
              activeFile={view.activeFile}
              onToggle={toggleDir}
              onOpen={openFile}
            />
          )}
        </aside>
        <Splitter
          direction="vertical"
          onStart={() => (dragBase.current = st.sidebarWidth)}
          onDrag={(d) => update((s) => ({ ...s, sidebarWidth: clamp(dragBase.current + d, 180, 640) }))}
        />
        <div className="center" ref={centerRef}>
          {!project && <Welcome onAdd={addProject} />}
          {project && (
            <div className="editor-wrap" style={{ flex: `${st.editorRatio} 1 0` }}>
              <EditorPane
                key={project.id}
                root={project.path}
                openFiles={view.openFiles}
                activeFile={view.activeFile}
                onActivate={(path) => updateView((v) => ({ ...v, activeFile: path }))}
                onClose={closeFile}
                onInfo={setFileInfo}
              />
            </div>
          )}
          {project && (
            <Splitter
              direction="horizontal"
              onStart={() => (dragBase.current = st.editorRatio)}
              onDrag={(d) => {
                const h = centerRef.current?.clientHeight ?? 1;
                update((s) => ({ ...s, editorRatio: clamp(dragBase.current + d / h, 0.12, 0.9) }));
              }}
            />
          )}
          {/* 终端区一直挂着(没项目时藏起来),里面所有项目的终端都在,只显示当前这个 */}
          <div
            className="terminal-wrap"
            style={{ flex: `${1 - st.editorRatio} 1 0`, display: project ? "flex" : "none" }}
          >
            <TerminalPane
              tabs={projectTerms?.tabs ?? []}
              activeId={projectTerms?.active ?? null}
              shells={shells}
              onActivate={(id) =>
                project && setTerms((prev) => ({ ...prev, [project.id]: { ...prev[project.id], active: id } }))
              }
              onNew={newTerminal}
              onClose={(id) => project && closeTerminal(project.id, id)}
            >
              {Object.entries(terms).flatMap(([pid, pt]) => {
                const owner = st.projects.find((p) => p.id === pid);
                if (!owner) return [];
                return pt.tabs.map((tab) => (
                  <TerminalView
                    key={tab.id}
                    id={tab.id}
                    shell={tab.shell}
                    cwd={owner.path}
                    visible={pid === st.activeId && pt.active === tab.id}
                    // 正常退出(敲了 exit)直接关掉标签,出错退出留着让人看输出
                    onExit={(code) => (code === 0 ? closeTerminal(pid, tab.id) : patchTerminal(pid, tab.id, { exited: true }))}
                    onTitle={(title) => patchTerminal(pid, tab.id, { title })}
                  />
                ));
              })}
            </TerminalPane>
          </div>
        </div>
      </div>
      <StatusBar path={project?.path ?? null} branch={branch} file={view.activeFile ? fileInfo : null} />
    </div>
  );
}
