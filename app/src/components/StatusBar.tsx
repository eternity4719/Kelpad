// 最底下一行。左:分支(点了切分支)、领先落后、自定义状态栏(settings.json 的 statusLine)、项目路径;右:AI 标的终端状态、当前文件信息、Git 面板开关
import { ArrowDown, ArrowUp, GitBranch, GitCompareArrows, Settings } from "lucide-react";
import type { GitStatus } from "../lib/git";
import type { FileInfo } from "./CodeView";
import type { StatusLineState } from "../hooks/useStatusLine";
import { parseAnsi } from "../lib/ansi";
import { t } from "../lib/i18n";

type Props = {
  path: string | null;
  git: GitStatus | null;
  /** 自定义状态栏(settings.json 的 statusLine)的输出 */
  custom: StatusLineState;
  /** AI 经 MCP 给终端标的状态,各有几个;点了跳到第一个有结果的 */
  tasks: { running: number; done: number; error: number };
  onTasks: () => void;
  file: FileInfo | null;
  gitOpen: boolean;
  onBranches: () => void;
  onToggleGit: () => void;
  onSettings: () => void;
};

export function StatusBar(p: Props) {
  const changes = p.git?.files.length ?? 0;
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
        {p.custom?.text && (
          <span className="status-item status-custom" title={t("自定义状态栏(settings.json 的 statusLine)")}>
            {/* 各段包在一个普通 span 里:直接做 flex 子项的话段首段尾的空格会被吞掉 */}
            <span>
              {parseAnsi(p.custom.text).map((s, i) => (
                <span key={i} style={s.style}>
                  {s.text}
                </span>
              ))}
            </span>
          </span>
        )}
        {p.custom?.error && (
          <span className="status-item sev-error" title={p.custom.error}>
            {t("状态栏命令出错")}
          </span>
        )}
        {p.path && <span className="status-item dim">{p.path}</span>}
      </div>
      <div className="status-right">
        {p.tasks.running + p.tasks.done + p.tasks.error > 0 && (
          <button
            className="status-item"
            onClick={p.onTasks}
            title={t("AI 标记的终端:进行中 {r} · 完成 {d} · 出错 {e}(点了跳到有结果的那个)", {
              r: p.tasks.running,
              d: p.tasks.done,
              e: p.tasks.error,
            })}
          >
            {p.tasks.running > 0 && (
              <>
                <span className="status-dot running" />
                {p.tasks.running}
              </>
            )}
            {p.tasks.done > 0 && (
              <>
                <span className="status-dot done" />
                {p.tasks.done}
              </>
            )}
            {p.tasks.error > 0 && (
              <>
                <span className="status-dot error" />
                {p.tasks.error}
              </>
            )}
          </button>
        )}
        {p.file && (
          <>
            {p.file.lines >= 0 && <span className="status-item">{t("{n} 行", { n: p.file.lines })}</span>}
            <span className="status-item">{p.file.encoding}</span>
            <span className="status-item">{p.file.language}</span>
          </>
        )}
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
