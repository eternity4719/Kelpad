// 小菜单:右键菜单贴着鼠标弹出,终端类型菜单贴着按钮弹出。点外面、按 Esc、选了一项都收起;靠窗口边时往回挪,不出界
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cssPx } from "../lib/appearance";

export type MenuItem = { label: string; icon?: React.ReactNode; /** 右边灰字写的快捷键 */ hint?: string; onClick: () => void } | "separator";

type Props = { x: number; y: number; items: MenuItem[]; onClose: () => void };

export function ContextMenu({ x, y, items, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: cssPx(x), top: cssPx(y) });

  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      left: cssPx(Math.max(6, Math.min(x, window.innerWidth - r.width - 6))),
      top: cssPx(Math.max(6, Math.min(y, window.innerHeight - r.height - 6))),
    });
  }, [x, y]);

  useEffect(() => {
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div className="context-menu" ref={box} style={pos} onContextMenu={(e) => e.preventDefault()}>
      {items.map((item, i) =>
        item === "separator" ? (
          <div key={i} className="menu-sep" />
        ) : (
          <div
            key={i}
            className="menu-item"
            onClick={() => {
              onClose();
              item.onClick();
            }}
          >
            <span className="menu-icon">{item.icon}</span>
            {item.label}
            {item.hint && <span className="menu-hint">{item.hint}</span>}
          </div>
        ),
      )}
    </div>
  );
}
