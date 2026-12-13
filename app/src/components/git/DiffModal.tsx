// 点改动列表里的文件弹出来的对比窗。没暂存的能直接暂存/撤销,已暂存的能取消暂存
import { useEffect, useState } from "react";
import { FileText, Minus, Plus, Undo2 } from "lucide-react";
import { gitVersions, STATUS_LABEL, type Change, type Versions } from "../../lib/git";
import { baseName } from "../../lib/api";
import { Modal } from "../Modal";
import { t } from "../../lib/i18n";
import { DiffView } from "./DiffView";

type Props = {
  root: string;
  change: Change;
  onClose: () => void;
  onStage: (c: Change) => void;
  onUnstage: (c: Change) => void;
  onDiscard: (c: Change) => void;
  onOpenFile: (rel: string) => void;
};

export function DiffModal({ root, change, onClose, onStage, onUnstage, onDiscard, onOpenFile }: Props) {
  const [versions, setVersions] = useState<Versions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVersions(null);
    gitVersions(root, change.path, change.orig, change.staged ? "index" : "worktree")
      .then(setVersions)
      .catch((e) => setError(String(e)));
  }, [root, change]);

  const title = (
    <span className="diff-title">
      <span className={`status-letter s-${change.code}`}>{change.code}</span>
      <span>{change.path}</span>
      {change.orig && <span className="dim">← {change.orig}</span>}
      <span className="dim small">
        {STATUS_LABEL[change.code] ? t(STATUS_LABEL[change.code]) : change.code} · {change.staged ? t("已暂存") : t("未暂存")}
      </span>
    </span>
  );

  const actions = (
    <>
      {change.code !== "D" && (
        <button className="ghost-btn small" onClick={() => onOpenFile(change.path)}>
          <FileText size={14} /> {t("打开文件")}
        </button>
      )}
      {!change.staged && (
        <button className="ghost-btn small danger-text" onClick={() => onDiscard(change)}>
          <Undo2 size={14} /> {t("撤销改动")}
        </button>
      )}
      {!change.staged && (
        <button className="ghost-btn small" onClick={() => onStage(change)}>
          <Plus size={14} /> {t("暂存")}
        </button>
      )}
      {change.staged && (
        <button className="ghost-btn small" onClick={() => onUnstage(change)}>
          <Minus size={14} /> {t("取消暂存")}
        </button>
      )}
    </>
  );

  return (
    <Modal title={title} onClose={onClose} actions={actions}>
      {error ? <div className="placeholder error-text">{error}</div> : <DiffView versions={versions} name={baseName(change.path)} />}
    </Modal>
  );
}
