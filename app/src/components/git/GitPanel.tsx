// 右边的 Git 面板:分支、拉取推送、提交框、改动列表、提交历史。
// 点改动或提交都是弹窗,面板本身不跳页
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  FileText,
  GitBranch,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Undo2,
} from "lucide-react";
import { baseName } from "../../lib/api";
import { gitCommit, gitLog, gitRemote, splitChanges, type Change, type Commit, type GitStatus } from "../../lib/git";
import { HistoryList } from "./HistoryList";

type Props = {
  root: string;
  status: GitStatus | null;
  refresh: () => void;
  onOpenChange: (c: Change) => void;
  onOpenCommit: (hash: string) => void;
  onBranches: () => void;
  onStage: (changes: Change[]) => void;
  onUnstage: (changes: Change[]) => void;
  onDiscard: (changes: Change[]) => void;
  onOpenFile: (rel: string) => void;
  toast: (kind: "ok" | "error" | "info", title: string, detail?: string) => void;
  historyAll: boolean;
  setHistoryAll: (v: boolean) => void;
};

const LOG_LIMIT = 400;
const LOG_POLL_MS = 5000;

function ChangeRow({
  c,
  onOpen,
  actions,
}: {
  c: Change;
  onOpen: () => void;
  actions: React.ReactNode;
}) {
  const slash = c.path.replace(/\/$/, "").lastIndexOf("/");
  return (
    <div className="change-row" onClick={onOpen} title={c.orig ? `${c.orig} → ${c.path}` : c.path}>
      <span className={`status-letter s-${c.code}`}>{c.code}</span>
      <span className="change-name">{baseName(c.path.replace(/\/$/, "")) + (c.path.endsWith("/") ? "/" : "")}</span>
      <span className="change-dir">{slash > 0 ? c.path.slice(0, slash) : ""}</span>
      <span className="row-actions" onClick={(e) => e.stopPropagation()}>
        {actions}
      </span>
    </div>
  );
}

export function GitPanel(props: Props) {
  const { root, status, refresh, toast } = props;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [logError, setLogError] = useState<string | null>(null);

  const loadLog = useCallback(() => {
    gitLog(root, props.historyAll, LOG_LIMIT)
      .then((list) => {
        setLogError(null);
        setCommits((prev) => (prev.length === list.length && prev[0]?.hash === list[0]?.hash && JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      })
      .catch((e) => setLogError(String(e)));
  }, [root, props.historyAll]);

  useEffect(() => {
    setCommits([]);
    if (!status?.isRepo) return;
    loadLog();
    const timer = window.setInterval(() => document.hasFocus() && loadLog(), LOG_POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadLog, status?.isRepo]);

  // 切了分支、提交或拉取后领先落后变了:马上重读历史,不等下一轮
  useEffect(() => {
    if (status?.isRepo) loadLog();
  }, [status?.branch, status?.ahead, status?.behind]);

  if (!status) return <div className="git-panel"><div className="panel-empty">读取中…</div></div>;
  if (!status.isRepo) {
    return (
      <div className="git-panel">
        <div className="section-head"><span>Git</span></div>
        <div className="panel-empty">这个文件夹不是 Git 仓库</div>
      </div>
    );
  }

  const { staged, unstaged } = splitChanges(status);
  const commitAll = staged.length === 0;
  const canCommit = message.trim() !== "" && (staged.length > 0 || unstaged.length > 0) && !busy;

  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await fn();
    } finally {
      setBusy(null);
      refresh();
      loadLog();
    }
  };

  const doCommit = () =>
    canCommit &&
    run("commit", async () => {
      try {
        const out = await gitCommit(root, message.trim(), commitAll, false);
        setMessage("");
        toast("ok", "已提交", out.split("\n")[0]);
      } catch (e) {
        toast("error", "提交失败", String(e));
      }
    });

  const remote = (op: "push" | "pull" | "fetch") =>
    run(op, async () => {
      const name = { push: "推送", pull: "拉取", fetch: "抓取" }[op];
      try {
        const out = await gitRemote(root, op);
        toast("ok", `${name}完成`, out.trim() || undefined);
      } catch (e) {
        toast("error", `${name}失败`, String(e));
      }
    });

  const spin = (name: string, icon: React.ReactNode) => (busy === name ? <Loader2 size={15} className="spin" /> : icon);

  return (
    <div className="git-panel">
      <div className="git-head">
        <button className="branch-btn" onClick={props.onBranches} title="切换 / 新建分支">
          <GitBranch size={14} />
          <span className="ellipsis">{status.branch ?? "(游离 HEAD)"}</span>
          <ChevronDown size={13} className="dim" />
        </button>
        <span className="spacer" />
        <button className="icon-btn" title={`拉取(只快进)${status.behind ? `,落后 ${status.behind}` : ""}`} disabled={!!busy} onClick={() => remote("pull")}>
          {spin("pull", <ArrowDownToLine size={15} />)}
          {status.behind > 0 && <span className="count">{status.behind}</span>}
        </button>
        <button className="icon-btn" title={`推送${status.ahead ? `,领先 ${status.ahead}` : ""}`} disabled={!!busy} onClick={() => remote("push")}>
          {spin("push", <ArrowUpFromLine size={15} />)}
          {status.ahead > 0 && <span className="count">{status.ahead}</span>}
        </button>
        <button className="icon-btn" title="抓取远端并刷新" disabled={!!busy} onClick={() => remote("fetch")}>
          {spin("fetch", <RefreshCw size={14} />)}
        </button>
      </div>

      <div className="commit-box">
        <textarea
          placeholder="提交信息(Ctrl+Enter 提交)"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.ctrlKey) {
              e.preventDefault();
              void doCommit();
            }
          }}
        />
        <button className="primary-btn full" disabled={!canCommit} onClick={() => void doCommit()}>
          {busy === "commit" ? <Loader2 size={15} className="spin" /> : null}
          {staged.length > 0
            ? `提交 ${staged.length} 个已暂存的改动`
            : unstaged.length > 0
              ? `提交全部 ${unstaged.length} 个改动`
              : "没有要提交的改动"}
        </button>
      </div>

      <div className="changes">
        {staged.length > 0 && (
          <>
            <div className="sub-head">
              <span>已暂存 {staged.length}</span>
              <button className="icon-btn" title="全部取消暂存" onClick={() => props.onUnstage(staged)}>
                <Minus size={14} />
              </button>
            </div>
            {staged.map((c) => (
              <ChangeRow
                key={"s" + c.path}
                c={c}
                onOpen={() => props.onOpenChange(c)}
                actions={
                  <>
                    {c.code !== "D" && (
                      <button className="icon-btn" title="打开文件" onClick={() => props.onOpenFile(c.path)}>
                        <FileText size={13} />
                      </button>
                    )}
                    <button className="icon-btn" title="取消暂存" onClick={() => props.onUnstage([c])}>
                      <Minus size={14} />
                    </button>
                  </>
                }
              />
            ))}
          </>
        )}
        <div className="sub-head">
          <span>改动 {unstaged.length}</span>
          {unstaged.length > 0 && (
            <span>
              <button className="icon-btn" title="全部撤销" onClick={() => props.onDiscard(unstaged)}>
                <Undo2 size={13} />
              </button>
              <button className="icon-btn" title="全部暂存" onClick={() => props.onStage(unstaged)}>
                <Plus size={14} />
              </button>
            </span>
          )}
        </div>
        {unstaged.length === 0 && staged.length === 0 && <div className="panel-empty small">没有改动</div>}
        {unstaged.map((c) => (
          <ChangeRow
            key={"u" + c.path}
            c={c}
            onOpen={() => props.onOpenChange(c)}
            actions={
              <>
                {c.code !== "D" && !c.path.endsWith("/") && (
                  <button className="icon-btn" title="打开文件" onClick={() => props.onOpenFile(c.path)}>
                    <FileText size={13} />
                  </button>
                )}
                <button className="icon-btn" title="撤销改动" onClick={() => props.onDiscard([c])}>
                  <Undo2 size={13} />
                </button>
                <button className="icon-btn" title="暂存" onClick={() => props.onStage([c])}>
                  <Plus size={14} />
                </button>
              </>
            }
          />
        ))}
      </div>

      <div className="sub-head history-head">
        <span>历史</span>
        <span className="seg">
          <button className={!props.historyAll ? "on" : ""} onClick={() => props.setHistoryAll(false)}>
            当前分支
          </button>
          <button className={props.historyAll ? "on" : ""} onClick={() => props.setHistoryAll(true)}>
            全部分支
          </button>
        </span>
      </div>
      {logError ? <div className="panel-empty error-text">{logError}</div> : <HistoryList commits={commits} onOpen={props.onOpenCommit} />}
    </div>
  );
}
