// 和 Rust 后端打交道的薄封装,命令名和参数与 src-tauri/src 里的 #[tauri::command] 一一对应
import { Channel, invoke } from "@tauri-apps/api/core";

export type Entry = { name: string; path: string; dir: boolean };

export type FileContent =
  | { kind: "text"; text: string; mtime: number; encoding: string }
  | { kind: "binary"; size: number }
  | { kind: "tooLarge"; size: number };

export type ShellInfo = { id: string; label: string };

export type PtyEvent = { kind: "data"; b64: string } | { kind: "exit"; code: number };

export const listDir = (path: string) => invoke<Entry[]>("list_dir", { path });
export const readFile = (path: string) => invoke<FileContent>("read_file", { path });
export const fileMtime = (path: string) => invoke<number | null>("file_mtime", { path });

export const listShells = () => invoke<ShellInfo[]>("list_shells");

export function ptySpawn(
  id: number,
  shell: string,
  cwd: string,
  cols: number,
  rows: number,
  onEvent: (e: PtyEvent) => void,
) {
  const channel = new Channel<PtyEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("pty_spawn", { id, shell, cwd, cols, rows, onEvent: channel });
}

export const ptyWrite = (id: number, data: string) => invoke<void>("pty_write", { id, data });
export const ptyResize = (id: number, cols: number, rows: number) =>
  invoke<void>("pty_resize", { id, cols, rows });
export const ptyKill = (id: number) => invoke<void>("pty_kill", { id });

export const startupFolder = () => invoke<string | null>("startup_folder");
export const pathIsDir = (path: string) => invoke<boolean>("path_is_dir", { path });
export const revealInExplorer = (path: string) => invoke<void>("reveal_in_explorer", { path });
export const contextMenuEnabled = () => invoke<boolean>("context_menu_enabled");
export const setContextMenu = (enable: boolean, label: string) => invoke<void>("set_context_menu", { enable, label });

export const loadState = () => invoke<string | null>("load_state");
export const saveState = (json: string) => invoke<void>("save_state", { json });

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
export function relativePath(root: string, path: string): string {
  const r = root.replace(/[\\/]+$/, "");
  return path.toLowerCase().startsWith(r.toLowerCase()) ? path.slice(r.length).replace(/^[\\/]/, "") : path;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
