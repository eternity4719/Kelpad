// 和后端打交道的薄封装,命令名和参数与 core/src/commands.rs 的命令表一一对应
import { call, desktop, IS_TAURI, PREVIEW_PORT, SEP, WINDOW_LABEL } from "./ipc";
import type { CodeSymbol } from "./symbols";
export { ptySpawn, ptyWrite, ptyResize, ptyKill, ptyDetach, ptyAttach, type PtyEvent } from "./ipc";

export type Entry = { name: string; path: string; dir: boolean };

export type FileContent =
  | { kind: "text"; text: string; mtime: number; encoding: string }
  | { kind: "binary"; size: number }
  | { kind: "tooLarge"; size: number };

export type ShellInfo = { id: string; label: string };

export const listDir = (path: string) => call<Entry[]>("list_dir", { path });
export const readFile = (path: string) => call<FileContent>("read_file", { path });
export const fileMtime = (path: string) => call<number | null>("file_mtime", { path });
export const pathIsDir = (path: string) => call<boolean>("path_is_dir", { path });
export const listFiles = (root: string) => call<string[]>("list_files", { root });

/** 命中的一行:行从 1 数,列和长度按 UTF-16(和编辑器一致) */
export type Hit = { path: string; line: number; col: number; len: number; text: string };

/** 找这个名字的定义(按写法认,不是语言服务);点的就是定义本身、这种语言认不了时是空的 */
export const findDefinitions = (root: string, { path, name, line, col }: CodeSymbol) =>
  call<Hit[]>("find_definitions", { root, path, name, line, col });

export const listShells = () => call<ShellInfo[]>("list_shells");

/** 项目里某个文件的 HTML 预览网址:项目文件夹当网站根目录,相对路径和 GitHub Pages 一样解析 */
export async function previewUrl(root: string, path: string) {
  const url = await call<string>("preview_url", { root, path });
  // 网页版后端只给路径,主机名用浏览器现在访问的这个,端口换成预览端口
  return IS_TAURI ? url : `${location.protocol}//${location.hostname}:${PREVIEW_PORT}${url}`;
}

/** 这个窗口的界面状态(按窗口分开存,见 core/src/windows.rs) */
export const loadState = () => call<unknown>("load_state", { window: WINDOW_LABEL });
export const saveState = (json: string) => call<void>("save_state", { window: WINDOW_LABEL, json });

// 只有桌面版才有
export const startupFolder = () => desktop<string | null>("startup_folder");

/** 开一个新窗口(桌面版);handoff 是交给它的项目和终端(从这个窗口搬过去的) */
export const openWindow = (handoff: unknown = null) => desktop<string>("open_window", { handoff });
/** 新窗口加载完拿别的窗口交过来的东西,没有就是 null */
export const takeHandoff = () => (IS_TAURI ? desktop<unknown>("take_handoff") : Promise.resolve(null));

/** 告诉后端这个窗口现在有哪些项目、终端(MCP 的调用、「用 Kelpad 打开」的文件夹按它交给对应的窗口) */
export const windowSync = (projects: string[], terminals: number[]) =>
  call<void>("window_sync", { window: WINDOW_LABEL, projects, terminals });
export const revealInExplorer = (path: string) => desktop<void>("reveal_in_explorer", { path });
export const contextMenuEnabled = () => desktop<boolean>("context_menu_enabled");
export const setContextMenu = (enable: boolean, label: string) => desktop<void>("set_context_menu", { enable, label });

/** base64 → 字节,交给 xterm 自己按 UTF-8 拼字(一个汉字被拆在两次输出里也不会乱码) */
export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** 斜杠统一成后端那台机器的、去掉末尾分隔符(盘符根 `D:\`、Linux 根 `/` 留着) */
export function trimSep(path: string): string {
  const p = path.replace(/[\\/]/g, SEP);
  if (/^[a-z]:[\\/]?$/i.test(p)) return p.slice(0, 2) + SEP;
  return p.replace(/[\\/]+$/, "") || SEP;
}

/** 比较、查找用的键:统一分隔符、去掉末尾分隔符、小写 */
export const pathKey = (path: string) => trimSep(path).toLowerCase();

/** path 是不是 root 本身或在它里面(按整段目录名比,D:\proj 不算 D:\project 里面) */
export function isUnder(root: string, path: string): boolean {
  const r = pathKey(root);
  const p = pathKey(path);
  return p === r || p.startsWith(r.endsWith(SEP) ? r : r + SEP);
}

/** 用记事本打开 settings.json(只有桌面版有) */
export const openSettings = () => desktop<void>("open_settings");

/** 路径里最后一个分隔符的位置(两种斜杠都认) */
export const lastSep = (p: string) => Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));

/** 拼路径,用后端那台机器的分隔符 */
export const joinPath = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, "")}${SEP}${name}`;

/** 相对项目根的路径,用在标签页提示和状态栏;不在项目里的原样返回 */
export function relativePath(root: string, path: string): string {
  if (!isUnder(root, path)) return path;
  return path.slice(trimSep(root).length).replace(/^[\\/]+/, "");
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
