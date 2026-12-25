// 右边的 Git 面板:分支、拉取推送、提交框、改动列表、提交历史。
// 点改动或提交都是弹窗,面板本身不跳页
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Undo2,
} from "lucide-react";
import { baseName } from "../../lib/api";
import { cssPx } from "../../lib/appearance";
import { gitCommit, gitLog, gitRemote, splitChanges, type Change, type Commit, type GitStatus } from "../../lib/git";
import { HistoryList } from "./HistoryList";
import { Splitter } from "../Splitter";
import { t } from "../../lib/i18n";
import { modKey } from "../../lib/ipc";

type Props = {
  root: string;
  status: GitStatus | null;
  refresh: () => void;
  onOpenChange: (c: Change) => void;
  onOpenCommit: (hash: string) => void;
  onBranches: () => void;
  onRemotes: () => void;
  onStage: (changes: Change[]) => void;
  onUnstage: (changes: Change[]) => void;
  onDiscard: (changes: Change[]) => void;
  onOpenFile: (rel: string) => void;
  toast: (kind: "ok" | "error" | "info", title: string, detail?: string) => void;
  historyAll: boolean;
  setHistoryAll: (v: boolean) => void;
  /** 改动列表的高度,拖它和历史之间的分隔条改;null = 按内容撑开 */
  changesHeight: number | null;
  setChangesHeight: (h: number) => void;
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
  const panelRef = useRef<HTMLDivElement>(null);
  const changesRef = useRef<HTMLDivElement>(null);
  const dragBase = useRef(0);

  /** 每次读历史加一:切了「全部分支」开关后,前一次慢的结果晚回来不能盖掉新的 */
  const logSeq = useRef(0);

  const loadLog = useCallback(() => {
    const seq = ++logSeq.current;
    gitLog(root, props.historyAll, LOG_LIMIT)
      .then((list) => {
        if (seq !== logSeq.current) return;
        setLogError(null);
        setCommits((prev) => (prev.length === list.length && prev[0]?.hash === list[0]?.hash && JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      })
      .catch((e) => seq === logSeq.current && setLogError(String(e)));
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

  if (!status) return <div className="git-panel"><div className="panel-empty">{t("读取中…")}</div></div>;
  if (!status.isRepo) {
    return (
      <div className="git-panel">
        <div className="section-head"><span>Git</span></div>
        <div className="panel-empty">{t("这个文件夹不是 Git 仓库")}</div>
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
        toast("ok", t("已提交"), out.split("\n")[0]);
      } catch (e) {
        toast("error", t("提交失败"), String(e));
      }
    });

  const remote = (op: "push" | "pull" | "fetch") =>
    run(op, async () => {
      const done = { push: "推送完成", pull: "拉取完成", fetch: "抓取完成" }[op];
      const failed = { push: "推送失败", pull: "拉取失败", fetch: "抓取失败" }[op];
      try {
        const out = await gitRemote(root, op);
        toast("ok", t(done), out.trim() || undefined);
      } catch (e) {
        toast("error", t(failed), String(e));
      }
    });

  const spin = (name: string, icon: React.ReactNode) => (busy === name ? <Loader2 size={15} className="spin" /> : icon);

  return (
    <div className="git-panel" ref={panelRef}>
      <div className="git-head">
        <button className="branch-btn" onClick={props.onBranches} title={t("切换 / 新建分支")}>
          <GitBranch size={14} />
          <span className="ellipsis">{status.branch ?? t("(游离 HEAD)")}</span>
          <ChevronDown size={13} className="dim" />
        </button>
        <button className="icon-btn" title={t("远端仓库")} onClick={props.onRemotes}>
          <Globe size={14} />
        </button>
        <span className="spacer" />
        <button className="icon-btn" title={t("拉取(只快进)") + (status.behind ? t(",落后 {n}", { n: status.behind }) : "")} disabled={!!busy} onClick={() => remote("pull")}>
          {spin("pull", <ArrowDownToLine size={15} />)}
          {status.behind > 0 && <span className="count">{status.behind}</span>}
        </button>
        <button className="icon-btn" title={t("推送") + (status.ahead ? t(",领先 {n}", { n: status.ahead }) : "")} disabled={!!busy} onClick={() => remote("push")}>
          {spin("push", <ArrowUpFromLine size={15} />)}
          {status.ahead > 0 && <span className="count">{status.ahead}</span>}
        </button>
        <button className="icon-btn" title={t("抓取远端并刷新")} disabled={!!busy} onClick={() => remote("fetch")}>
          {spin("fetch", <RefreshCw size={14} />)}
        </button>
      </div>

      <div className="commit-box">
        <textarea
          placeholder={t("提交信息(Ctrl+Enter 提交)")}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && modKey(e)) {
              e.preventDefault();
              void doCommit();
            }
          }}
        />
        <button className="primary-btn full" disabled={!canCommit} onClick={() => void doCommit()}>
          {busy === "commit" ? <Loader2 size={15} className="spin" /> : null}
          {staged.length > 0
            ? t("提交 {n} 个已暂存的改动", { n: staged.length })
            : unstaged.length > 0
              ? t("提交全部 {n} 个改动", { n: unstaged.length })
              : t("没有要提交的改动")}
        </button>
      </div>

      <div
        className={`changes${props.changesHeight ? " sized" : ""}`}
        style={props.changesHeight ? { height: props.changesHeight } : undefined}
        ref={changesRef}
      >
        {staged.length > 0 && (
          <>
            <div className="sub-head">
              <span>{t("已暂存 {n}", { n: staged.length })}</span>
              <button className="icon-btn" title={t("全部取消暂存")} onClick={() => props.onUnstage(staged)}>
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
                      <button className="icon-btn" title={t("打开文件")} onClick={() => props.onOpenFile(c.path)}>
                        <FileText size={13} />
                      </button>
                    )}
                    <button className="icon-btn" title={t("取消暂存")} onClick={() => props.onUnstage([c])}>
                      <Minus size={14} />
                    </button>
                  </>
                }
              />
            ))}
          </>
        )}
        <div className="sub-head">
          <span>{t("改动 {n}", { n: unstaged.length })}</span>
          {unstaged.length > 0 && (
            <span>
              <button className="icon-btn" title={t("全部撤销")} onClick={() => props.onDiscard(unstaged)}>
                <Undo2 size={13} />
              </button>
              <button className="icon-btn" title={t("全部暂存")} onClick={() => props.onStage(unstaged)}>
                <Plus size={14} />
              </button>
            </span>
          )}
        </div>
        {unstaged.length === 0 && staged.length === 0 && <div className="panel-empty small">{t("没有改动")}</div>}
        {unstaged.map((c) => (
          <ChangeRow
            key={"u" + c.path}
            c={c}
            onOpen={() => props.onOpenChange(c)}
            actions={
              <>
                {c.code !== "D" && !c.path.endsWith("/") && (
                  <button className="icon-btn" title={t("打开文件")} onClick={() => props.onOpenFile(c.path)}>
                    <FileText size={13} />
                  </button>
                )}
                <button className="icon-btn" title={t("撤销改动")} onClick={() => props.onDiscard([c])}>
                  <Undo2 size={13} />
                </button>
                <button className="icon-btn" title={t("暂存")} onClick={() => props.onStage([c])}>
                  <Plus size={14} />
                </button>
              </>
            }
          />
        ))}
      </div>

      <Splitter
        horizontal
        onStart={() => {
          // 没拖过时高度是按内容撑开的,从现在实际的高度开始拖
          dragBase.current = changesRef.current?.offsetHeight ?? 200;
        }}
        onDrag={(d) => {
          // 上限是改动区顶到面板底、给历史留 160 像素(和 .changes.sized 的 max-height 一致)
          const panel = panelRef.current;
          const changes = changesRef.current;
          const max = panel && changes ? cssPx(panel.getBoundingClientRect().bottom - changes.getBoundingClientRect().top) - 160 : 600;
          props.setChangesHeight(Math.round(Math.min(max, Math.max(40, dragBase.current + d))));
        }}
      />

      <div className="sub-head history-head">
        <span>{t("历史")}</span>
        <span className="seg">
          <button className={!props.historyAll ? "on" : ""} onClick={() => props.setHistoryAll(false)}>
            {t("当前分支")}
          </button>
          <button className={props.historyAll ? "on" : ""} onClick={() => props.setHistoryAll(true)}>
            {t("全部分支")}
          </button>
        </span>
      </div>
      {logError ? <div className="panel-empty error-text">{logError}</div> : <HistoryList commits={commits} onOpen={props.onOpenCommit} />}
    </div>
  );
}
