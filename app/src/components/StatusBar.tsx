// 最底下一行。左:分支(点了切分支)、领先落后、项目路径;右:问题数、语言服务、当前文件信息、Git 面板开关
import { ArrowDown, ArrowUp, CircleAlert, CircleX, GitBranch, GitCompareArrows, Loader2, Settings, Zap } from "lucide-react";
import type { GitStatus } from "../lib/git";
import type { ServerStatus } from "../lib/lsp";
import type { FileInfo } from "./CodeView";
import { t } from "../lib/i18n";

type Props = {
  path: string | null;
  git: GitStatus | null;
  file: FileInfo | null;
  errors: number;
  warnings: number;
  servers: ServerStatus[];
  gitOpen: boolean;
  onBranches: () => void;
  onProblems: () => void;
  onServers: () => void;
  onToggleGit: () => void;
  onSettings: () => void;
};

export function StatusBar(p: Props) {
  const changes = p.git?.files.length ?? 0;
  const busy = p.servers.find((s) => s.state === "starting" || (s.state === "ready" && s.message));
  const running = p.servers.filter((s) => s.state === "ready" || s.state === "starting").length;
  return (
    <div className="status-bar">
      <div className="status-left">
        {p.git?.isRepo && (
          <button className="status-item branch" onClick={p.onBranches} title={t("切换分支")}>
            <GitBranch size={12} />
            {p.git.branch ?? t("(游离 HEAD)")}
          </button>
        )}
        {p.git?.isRepo && (p.git.ahead > 0 || p.git.behind > 0) && (
          <span className="status-item" title={t("领先 / 落后远端")}>
            {p.git.ahead > 0 && (
              <>
                <ArrowUp size={12} />
                {p.git.ahead}
              </>
            )}
            {p.git.behind > 0 && (
              <>
                <ArrowDown size={12} />
                {p.git.behind}
              </>
            )}
          </span>
        )}
        {p.path && <span className="status-item dim">{p.path}</span>}
      </div>
      <div className="status-right">
        {p.file && (
          <>
            {p.file.lines >= 0 && <span className="status-item">{t("{n} 行", { n: p.file.lines })}</span>}
            <span className="status-item">{p.file.encoding}</span>
            <span className="status-item">{p.file.language}</span>
          </>
        )}
        <button className="status-item" onClick={p.onProblems} title={t("问题")}>
          <CircleX size={12} className={p.errors ? "sev-error" : ""} />
          {p.errors}
          <CircleAlert size={12} className={p.warnings ? "sev-warning" : ""} />
          {p.warnings}
        </button>
        <button className="status-item" onClick={p.onServers} title={busy?.message || t("语言服务")}>
          {busy ? <Loader2 size={12} className="spin" /> : <Zap size={12} className={running ? "accent" : ""} />}
          {busy ? <span className="status-msg">{busy.label}{busy.message ? `:${busy.message}` : ""}</span> : running || ""}
        </button>
        <button className={`status-item${p.gitOpen ? " on" : ""}`} onClick={p.onToggleGit} title={t("Git 面板 (Ctrl+Shift+G)")}>
          <GitCompareArrows size={12} />
          {changes > 0 ? changes : ""}
        </button>
        <button className="status-item" onClick={p.onSettings} title={t("设置:字体、字号、语言 (Ctrl+,)")}>
          <Settings size={12} />
        </button>
      </div>
    </div>
  );
}
