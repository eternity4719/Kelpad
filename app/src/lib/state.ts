// 跨重启保留的界面状态,每个窗口一份(Rust 端 core/src/windows.rs 管读写,存在一个 state.json 里)
import { loadState, saveState } from "./api";
import { onExit, WINDOW_LABEL } from "./ipc";

export type Project = { id: string; name: string; path: string };

/** 每个项目自己的那份:打开了哪些文件、目录树展开了哪些 */
export type ProjectView = {
  openFiles: string[];
  activeFile: string | null;
  expanded: string[];
  /** 「和终端同一排标签」时:中间现在显示的是文件(activeFile)还是终端 */
  fileShown?: boolean;
};

export type Persisted = {
  version: 1;
  projects: Project[];
  activeId: string | null;
  views: Record<string, ProjectView>;
  sidebarWidth: number;
  /** 左栏项目列表的高度(像素),拖过分隔条才有;null = 按内容撑开、最多占四成 */
  projectsHeight: number | null;
  gitOpen: boolean;
  gitWidth: number;
  /** 历史看全部分支还是只看当前分支 */
  historyAll: boolean;
  /** Git 面板里改动列表的高度(像素),拖过分隔条才有;null = 按内容撑开、最多占四成半 */
  changesHeight: number | null;
  /** 终端左右分屏时左边占的比例 */
  termSplit: number;
  /** 提交详情弹窗左边文件列表的宽度 */
  commitFilesWidth: number;
};

export const DEFAULT_STATE: Persisted = {
  version: 1,
  projects: [],
  activeId: null,
  views: {},
  sidebarWidth: 280,
  projectsHeight: null,
  gitOpen: true,
  gitWidth: 340,
  historyAll: false,
  changesHeight: null,
  termSplit: 0.5,
  commitFilesWidth: 280,
};

export const emptyView = (): ProjectView => ({ openFiles: [], activeFile: null, expanded: [] });

export async function readPersisted(): Promise<Persisted> {
  const raw = await loadState();
  if (!raw || typeof raw !== "object") return DEFAULT_STATE;
  return { ...DEFAULT_STATE, ...(raw as Partial<Persisted>) };
}

let timer: number | undefined;
/** 攒着还没写的那份 */
let pending: Persisted | null = null;

/** 改动频繁(拖分隔条、展开目录),攒半秒写一次 */
export function persistSoon(state: Persisted) {
  pending = state;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    pending = null;
    void saveState(JSON.stringify(state));
  }, 500);
}

// 关窗口、关网页时把还没写的那份写掉
onExit(() => {
  if (!pending) return null;
  window.clearTimeout(timer);
  const json = JSON.stringify(pending);
  pending = null;
  return { cmd: "save_state", args: { window: WINDOW_LABEL, json } };
});
