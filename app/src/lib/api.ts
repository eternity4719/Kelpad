// 和后端打交道的薄封装,命令名和参数与 core/src/commands.rs 的命令表一一对应
import { call, desktop, IS_TAURI, PREVIEW_PORT, SEP } from "./ipc";
export { ptySpawn, ptyWrite, ptyResize, ptyKill, type PtyEvent } from "./ipc";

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

export const listShells = () => call<ShellInfo[]>("list_shells");

/** 项目里某个文件的 HTML 预览网址:项目文件夹当网站根目录,相对路径和 GitHub Pages 一样解析 */
export async function previewUrl(root: string, path: string) {
  const url = await call<string>("preview_url", { root, path });
  // 网页版后端只给路径,主机名用浏览器现在访问的这个,端口换成预览端口
  return IS_TAURI ? url : `${location.protocol}//${location.hostname}:${PREVIEW_PORT}${url}`;
}

export const loadState = () => call<string | null>("load_state");
export const saveState = (json: string) => call<void>("save_state", { json });

// 只有桌面版才有
export const startupFolder = () => desktop<string | null>("startup_folder");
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

/** 相对项目根的路径,用在标签页提示和状态栏 */
/** 路径里最后一个分隔符的位置(两种斜杠都认) */
export const lastSep = (p: string) => Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));

/** 拼路径,用后端那台机器的分隔符 */
export const joinPath = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, "")}${SEP}${name}`;

export function relativePath(root: string, path: string): string {
  const r = root.replace(/[\\/]+$/, "");
  return path.toLowerCase().startsWith(r.toLowerCase()) ? path.slice(r.length).replace(/^[\\/]/, "") : path;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
