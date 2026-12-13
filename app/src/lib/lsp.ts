// 语言服务:后端起进程、收报错,这里转成界面用的形状。对应 core/src/lsp.rs
import { call, desktop, SEP } from "./ipc";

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

export const lspOpen = (root: string, path: string, text: string) => call<boolean>("lsp_open", { root, path, text });
export const lspChange = (root: string, path: string, text: string) => call<void>("lsp_change", { root, path, text });
export const lspClose = (root: string, path: string) => call<void>("lsp_close", { root, path });
export const lspList = () => call<ServerStatus[]>("lsp_list");
/** 对某个位置问语言服务(跳转定义、悬停);行列从 0 开始,列按 UTF-16 */
export const lspRequest = (root: string, path: string, method: string, line: number, character: number) =>
  call<unknown>("lsp_request", { root, path, method, line, character });

type Range = { start: { line: number; character: number } };
type Location = { uri: string; range: Range };
type LocationLink = { targetUri: string; targetSelectionRange: Range };

/** 跳转定义的结果(一个、一串、或者 LocationLink)→ 第一个落点;不在本机文件里(jar 包里的库)返回 uri 留着报错 */
export function firstLocation(result: unknown): { path: string; line: number; col: number } | { uri: string } | null {
  const list = (Array.isArray(result) ? result : result ? [result] : []) as (Location | LocationLink)[];
  const first = list[0];
  if (!first) return null;
  const uri = "targetUri" in first ? first.targetUri : first.uri;
  const range = "targetSelectionRange" in first ? first.targetSelectionRange : first.range;
  if (!uri.startsWith("file:")) return { uri };
  return { path: uriToPath(uri), line: range.start.line + 1, col: range.start.character };
}

type MarkedString = string | { language: string; value: string };
type Hover = { contents: MarkedString | MarkedString[] | { kind: string; value: string } } | null;

/** 悬停结果 → Markdown 文本(各种写法统一),没内容返回空串 */
export function hoverMarkdown(result: unknown): string {
  const hover = result as Hover;
  if (!hover?.contents) return "";
  const one = (c: MarkedString | { kind: string; value: string }): string => {
    if (typeof c === "string") return c;
    if ("language" in c) return "```" + c.language + "\n" + c.value + "\n```";
    return c.kind === "plaintext" ? "```\n" + c.value + "\n```" : c.value;
  };
  const list = Array.isArray(hover.contents) ? hover.contents : [hover.contents];
  return list.map(one).filter((s) => s.trim()).join("\n\n---\n\n");
}
export const lspStop = (key: string) => call<void>("lsp_stop", { key });
export const lspStopRoot = (root: string) => call<void>("lsp_stop_root", { root });
export const openSettings = () => desktop<void>("open_settings");

/** `file:///D:/a%20b/c.kt`、`file:///d%3A/...` → `D:\a b\c.kt`(盘符统一大写,其余保持原样) */
export function uriToPath(uri: string): string {
  // 网页版服务器是 Linux 时:file:///home/a.kt → /home/a.kt
  if (SEP === "/") return decodeURIComponent(uri.replace(/^file:\/\//, ""));
  const p = decodeURIComponent(uri.replace(/^file:\/\/\/?/, "")).replace(/\//g, "\\");
  return p.replace(/^([a-z]):/, (_, d: string) => `${d.toUpperCase()}:`);
}

/** 查找用的键:小写路径 */
export const uriToKey = (uri: string) => uriToPath(uri).toLowerCase();

export const pathKey = (path: string) => path.replace(/[\\/]/g, SEP).replace(/[\\/]+$/, "").toLowerCase();

export function severityName(s: number | undefined): "error" | "warning" | "info" | "hint" {
  if (s === 1) return "error";
  if (s === 2) return "warning";
  if (s === 4) return "hint";
  return "info";
}
