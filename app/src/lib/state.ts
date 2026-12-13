// 跨重启保留的界面状态,整份存成 JSON(Rust 端只管读写文件)
import { loadState, saveState } from "./api";

export type Project = { id: string; name: string; path: string };

/** 每个项目自己的那份:打开了哪些文件、目录树展开了哪些 */
export type ProjectView = {
  openFiles: string[];
  activeFile: string | null;
  expanded: string[];
};

export type Persisted = {
  version: 1;
  projects: Project[];
  activeId: string | null;
  views: Record<string, ProjectView>;
  sidebarWidth: number;
  /** 代码区占中间一栏高度的比例,剩下的给终端 */
  editorRatio: number;
  gitOpen: boolean;
  gitWidth: number;
  /** 历史看全部分支还是只看当前分支 */
  historyAll: boolean;
};

export const DEFAULT_STATE: Persisted = {
  version: 1,
  projects: [],
  activeId: null,
  views: {},
  sidebarWidth: 280,
  editorRatio: 0.58,
  gitOpen: true,
  gitWidth: 340,
  historyAll: false,
};

export const emptyView = (): ProjectView => ({ openFiles: [], activeFile: null, expanded: [] });

export async function readPersisted(): Promise<Persisted> {
  const raw = await loadState();
  if (!raw) return DEFAULT_STATE;
  return { ...DEFAULT_STATE, ...(JSON.parse(raw) as Partial<Persisted>) };
}

let timer: number | undefined;

/** 改动频繁(拖分隔条、展开目录),攒半秒写一次 */
export function persistSoon(state: Persisted) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void saveState(JSON.stringify(state)), 500);
}
