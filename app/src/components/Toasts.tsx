// 右下角的提示:推送、提交这类操作的结果。成功的几秒后自己消失,出错的留着等人关
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";

export type Toast = { id: number; kind: "ok" | "error" | "info"; title: string; detail?: string };

export function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.kind === "ok" && <CheckCircle2 size={16} className="toast-icon" />}
          {t.kind === "error" && <CircleAlert size={16} className="toast-icon" />}
          {t.kind === "info" && <Info size={16} className="toast-icon" />}
          <div className="toast-text">
            <div className="toast-title">{t.title}</div>
            {t.detail && <pre className="toast-detail">{t.detail}</pre>}
          </div>
          <button className="icon-btn" onClick={() => onClose(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
