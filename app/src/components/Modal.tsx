// 弹窗:diff、提交详情、搜索这类「看一眼就走」的内容都用它。Esc 或点外面关掉,主界面布局不动
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { t } from "../lib/i18n";

type Props = {
  title: React.ReactNode;
  onClose: () => void;
  /** 宽度,默认占窗口九成 */
  width?: string;
  height?: string;
  /** 标题栏右边的按钮 */
  actions?: React.ReactNode;
  /** 标题栏不显示(快速打开这种只有一个输入框的) */
  bare?: boolean;
  /** 藏起来但不卸载(代码窗:关掉后编辑器留着,文件一直挂在语言服务上,再开时滚动位置还在) */
  hidden?: boolean;
  children: React.ReactNode;
};

export function Modal({ title, onClose, width = "90vw", height = "86vh", actions, bare, hidden, children }: Props) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // 搜索框里按 Esc 先关 CodeMirror 自己的搜索面板,它会自己拦下
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    // 冒泡阶段:编辑器里的搜索面板先处理 Esc(处理了会 preventDefault),没人要才关弹窗
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hidden]);

  return (
    <div
      className="modal-backdrop"
      style={hidden ? { display: "none" } : undefined}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" style={{ width, height }}>
        {!bare && (
          <div className="modal-head">
            <div className="modal-title">{title}</div>
            <div className="modal-actions">
              {actions}
              <button className="icon-btn" title={t("关闭 (Esc)")} onClick={onClose}>
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

type ConfirmProps = {
  title: string;
  message: React.ReactNode;
  confirmText: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function Confirm({ title, message, confirmText, danger, onConfirm, onClose }: ConfirmProps) {
  return (
    <Modal title={title} onClose={onClose} width="440px" height="auto">
      <div className="confirm">
        <div className="confirm-message">{message}</div>
        <div className="confirm-buttons">
          <button className="ghost-btn" onClick={onClose}>
            {t("取消")}
          </button>
          <button
            className={danger ? "danger-btn" : "primary-btn"}
            autoFocus
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}
