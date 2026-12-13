// 语言服务相关的两个弹窗:「问题」列出所有报错,「语言服务」看各个服务的状态、重启
import { CircleAlert, CircleX, Info, RotateCw, Settings, Square } from "lucide-react";
import { severityName, type LspDiagnostic, type ServerStatus } from "../lib/lsp";
import { lastSep } from "../lib/api";
import { IS_TAURI } from "../lib/ipc";
import { Modal } from "./Modal";
import { t } from "../lib/i18n";

type FileDiags = { path: string; rel: string; diags: LspDiagnostic[] };

export function SeverityIcon({ s }: { s?: number }) {
  const name = severityName(s);
  if (name === "error") return <CircleX size={14} className="sev-error" />;
  if (name === "warning") return <CircleAlert size={14} className="sev-warning" />;
  return <Info size={14} className="sev-info" />;
}

export function ProblemsModal({
  files,
  onOpen,
  onClose,
}: {
  files: FileDiags[];
  onOpen: (path: string, line: number, col: number) => void;
  onClose: () => void;
}) {
  const total = files.reduce((n, f) => n + f.diags.length, 0);
  return (
    <Modal
      title={
        <span className="diff-title">
          {t("问题")}
          <span className="dim small">{t("{n} 条", { n: total })}</span>
        </span>
      }
      onClose={onClose}
      width="900px"
      height="76vh"
    >
      <div className="search-results">
        {files.map((f) => (
          <div key={f.path} className="search-group">
            <div className="search-file">
              <span>{f.rel.slice(lastSep(f.rel) + 1)}</span>
              <span className="dim small">{f.rel}</span>
              <span className="count">{f.diags.length}</span>
            </div>
            {[...f.diags]
              .sort((a, b) => (a.severity ?? 3) - (b.severity ?? 3) || a.range.start.line - b.range.start.line)
              .map((d, i) => (
                <div key={i} className="search-hit" onClick={() => onOpen(f.path, d.range.start.line + 1, d.range.start.character)}>
                  <SeverityIcon s={d.severity} />
                  <span className="hit-text">{d.message}</span>
                  <span className="dim small nowrap">
                    {d.source ? `${d.source} · ` : ""}
                    {t("第 {n} 行", { n: d.range.start.line + 1 })}
                  </span>
                </div>
              ))}
          </div>
        ))}
        {total === 0 && <div className="panel-empty">{t("打开的文件里没有问题")}</div>}
      </div>
    </Modal>
  );
}

const STATE_LABEL: Record<ServerStatus["state"], string> = {
  starting: "启动中",
  ready: "运行中",
  exited: "已停止",
  missing: "没装",
  disabled: "已关闭",
};

export function LspModal({
  servers,
  onRestart,
  onStop,
  onSettings,
  onClose,
}: {
  servers: ServerStatus[];
  onRestart: (s: ServerStatus) => void;
  onStop: (s: ServerStatus) => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  // 网页版的设置文件在服务器数据目录里,没有记事本可开
  const actions = IS_TAURI && (
    <button className="ghost-btn small" onClick={onSettings}>
      <Settings size={14} /> {t("打开设置")}
    </button>
  );
  return (
    <Modal title={t("语言服务")} onClose={onClose} width="760px" height="auto" actions={actions}>
      <div className="lsp-list">
        <p className="dim small lsp-tip">
          {t(
            "打开某种语言的文件时自动启动对应的语言服务,用来在代码里标出报错。Kotlin 用 kotlin-lsp,TS/JS 用 typescript-language-server,Rust 用 rust-analyzer,Java 用 jdtls,Python 用 pyright,Go 用 gopls;没装的不会启动。刚启动时要导入工程、建索引,头几十秒的报错不准。",
          )}
        </p>
        {servers.length === 0 && <div className="panel-empty">{t("还没有启动任何语言服务")}</div>}
        {servers.map((s) => (
          <div key={s.key} className="lsp-row">
            <span className={`dot dot-${s.state}`} />
            <div className="lsp-info">
              <div>
                <b>{s.label}</b> <span className="dim small">{s.root}</span>
              </div>
              <div className="dim small">
                {t(STATE_LABEL[s.state])}
                {s.message ? ` · ${s.message}` : ""}
              </div>
            </div>
            <button className="ghost-btn small" onClick={() => onRestart(s)}>
              <RotateCw size={13} /> {t("重启")}
            </button>
            {(s.state === "starting" || s.state === "ready") && (
              <button className="ghost-btn small" onClick={() => onStop(s)}>
                <Square size={12} /> {t("停止")}
              </button>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
