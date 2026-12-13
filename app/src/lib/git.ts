// Git 面板用的后端接口,对应 src-tauri/src/git.rs
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

export type FileStatus = { path: string; orig: string | null; index: string; worktree: string };

export type GitStatus = {
  isRepo: boolean;
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  files: FileStatus[];
};

export type Blob = { kind: "text"; text: string } | { kind: "binary" } | { kind: "missing" };
export type Versions = { old: Blob; new: Blob };

export type Commit = {
  hash: string;
  parents: string[];
  author: string;
  time: number;
  refs: string[];
  subject: string;
};

export type ChangedFile = { path: string; orig: string | null; status: string };

export type CommitDetail = {
  hash: string;
  author: string;
  email: string;
  time: number;
  body: string;
  files: ChangedFile[];
};

export type Branch = { name: string; current: boolean; remote: boolean; upstream: string | null };

export const gitStatus = (root: string) => invoke<GitStatus>("git_status", { root });
/** mode:"worktree" 没暂存的改动,"index" 已暂存的,其他是提交号 */
export const gitVersions = (root: string, path: string, orig: string | null, mode: string) =>
  invoke<Versions>("git_versions", { root, path, orig, mode });
export const gitStage = (root: string, paths: string[]) => invoke<void>("git_stage", { root, paths });
export const gitUnstage = (root: string, paths: string[]) => invoke<void>("git_unstage", { root, paths });
export const gitDiscard = (root: string, tracked: string[], untracked: string[]) =>
  invoke<void>("git_discard", { root, tracked, untracked });
export const gitCommit = (root: string, message: string, all: boolean, amend: boolean) =>
  invoke<string>("git_commit", { root, message, all, amend });
export const gitRemote = (root: string, op: "push" | "pull" | "fetch") => invoke<string>("git_remote", { root, op });
export const gitLog = (root: string, all: boolean, limit: number) => invoke<Commit[]>("git_log", { root, all, limit });
export const gitCommitDetail = (root: string, hash: string) => invoke<CommitDetail>("git_commit_detail", { root, hash });
export const gitBranches = (root: string) => invoke<Branch[]>("git_branches", { root });
export const gitCheckout = (root: string, name: string, create: boolean) =>
  invoke<void>("git_checkout", { root, name, create });

export type Remote = { name: string; fetch: string; push: string };
export const gitRemotes = (root: string) => invoke<Remote[]>("git_remotes", { root });
export const openUrl = (url: string) => invoke<void>("open_url", { url });

/**
 * 远端地址 → 网页地址,认不出返回 null:
 * `git@github.com:a/b.git`、`ssh://git@host:22/a/b.git`、`https://***@host/a/b.git` 都变成 `https://host/a/b`
 */
export function webUrlOf(remote: string): string | null {
  const scp = remote.match(/^[\w.-]+@([^:/]+):(.+?)(?:\.git)?\/?$/);
  if (scp) return `https://${scp[1]}/${scp[2]}`;
  const url = remote.match(/^(?:ssh|git|https?):\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/);
  if (url) return `https://${url[1]}/${url[2]}`;
  return null;
}

/** 一个改动的文件在面板里的样子:已暂存和未暂存分两列 */
export type Change = { path: string; orig: string | null; code: string; staged: boolean; untracked: boolean };

export function splitChanges(status: GitStatus): { staged: Change[]; unstaged: Change[] } {
  const staged: Change[] = [];
  const unstaged: Change[] = [];
  for (const f of status.files) {
    if (f.index === "?" && f.worktree === "?") {
      unstaged.push({ path: f.path, orig: null, code: "U", staged: false, untracked: true });
      continue;
    }
    if (f.index !== " ") staged.push({ path: f.path, orig: f.orig, code: f.index, staged: true, untracked: false });
    if (f.worktree !== " ") unstaged.push({ path: f.path, orig: f.orig, code: f.worktree, staged: false, untracked: false });
  }
  return { staged, unstaged };
}

export const STATUS_LABEL: Record<string, string> = {
  M: "已修改",
  A: "新增",
  D: "已删除",
  R: "改名",
  C: "复制",
  U: "未跟踪",
  T: "类型变化",
};

export function relativeTime(unixSeconds: number): string {
  const diff = Date.now() / 1000 - unixSeconds;
  if (diff < 60) return t("刚刚");
  if (diff < 3600) return t("{n} 分钟前", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("{n} 小时前", { n: Math.floor(diff / 3600) });
  if (diff < 86400 * 30) return t("{n} 天前", { n: Math.floor(diff / 86400) });
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fullTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 仓库里的相对路径(正斜杠)→ 绝对路径 */
export function absPath(root: string, rel: string): string {
  return `${root.replace(/[\\/]+$/, "")}\\${rel.replace(/\/+$/, "").replace(/\//g, "\\")}`;
}
