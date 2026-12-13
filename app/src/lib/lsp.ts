// 语言服务:后端起进程、收报错,这里转成界面用的形状。对应 src-tauri/src/lsp.rs
import { invoke } from "@tauri-apps/api/core";

export type LspDiagnostic = {
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
  /** 1 错误 2 警告 3 信息 4 提示 */
  severity?: number;
  message: string;
  source?: string;
  code?: string | number;
};

export type ServerStatus = {
  key: string;
  root: string;
  server: string;
  label: string;
  state: "starting" | "ready" | "exited" | "missing" | "disabled";
  message: string;
  pid: number;
};

export const lspOpen = (root: string, path: string, text: string) => invoke<boolean>("lsp_open", { root, path, text });
export const lspChange = (root: string, path: string, text: string) => invoke<void>("lsp_change", { root, path, text });
export const lspClose = (root: string, path: string) => invoke<void>("lsp_close", { root, path });
export const lspList = () => invoke<ServerStatus[]>("lsp_list");
export const lspStop = (key: string) => invoke<void>("lsp_stop", { key });
export const lspStopRoot = (root: string) => invoke<void>("lsp_stop_root", { root });
export const openSettings = () => invoke<void>("open_settings");

/** `file:///D:/a%20b/c.kt`、`file:///d%3A/...` → `D:\a b\c.kt`(盘符统一大写,其余保持原样) */
export function uriToPath(uri: string): string {
  const p = decodeURIComponent(uri.replace(/^file:\/\/\/?/, "")).replace(/\//g, "\\");
  return p.replace(/^([a-z]):/, (_, d: string) => `${d.toUpperCase()}:`);
}

/** 查找用的键:小写路径 */
export const uriToKey = (uri: string) => uriToPath(uri).toLowerCase();

export const pathKey = (path: string) => path.replace(/\//g, "\\").toLowerCase();

export function severityName(s: number | undefined): "error" | "warning" | "info" | "hint" {
  if (s === 1) return "error";
  if (s === 2) return "warning";
  if (s === 4) return "hint";
  return "info";
}
