// 侧栏上半:项目列表。点一下切过去,目录树、代码、终端整套跟着换;按住拖动可以排序
import { useRef, useState } from "react";
import { AppWindow, Plus, X } from "lucide-react";
import type { Project } from "../lib/state";
import { t } from "../lib/i18n";

type Props = {
  projects: Project[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onMove: (from: number, to: number) => void;
  /** 右键项目:弹菜单(移到新窗口、从列表移除) */
  onMenu: (id: string, x: number, y: number) => void;
  /** 开一个新窗口(只有桌面版有) */
  onNewWindow?: () => void;
  /** 项目里终端标签上 AI 标的状态(出错 > 完成 > 进行中),在项目名后面画个点 */
  marks?: Record<string, "running" | "done" | "error">;
};

/** 名字首字母配个固定颜色,一眼认出是哪个项目 */
const PALETTE = ["#34d399", "#60a5fa", "#f472b6", "#fbbf24", "#a78bfa", "#f87171", "#22d3ee", "#fb923c"];

function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** 按下后移动超过这么多像素才算拖动,不然就是点击 */
const DRAG_THRESHOLD = 4;

export function ProjectList({ projects, activeId, onSelect, onAdd, onRemove, onMove, onMenu, onNewWindow, marks }: Props) {
  // 拖动排序用指针事件自己做:Tauri 开了「拖文件进窗口」,Windows 上网页自带的拖放就不能用了
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const start = useRef<{ index: number; y: number; moved: boolean } | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const indexAt = (y: number) => {
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    const i = rows.findIndex((r) => y < r.getBoundingClientRect().top + r.offsetHeight / 2);
    return i < 0 ? rows.length - 1 : i;
  };

  const onPointerDown = (e: React.PointerEvent, index: number) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    start.current = { index, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    if (!s.moved && Math.abs(e.clientY - s.y) < DRAG_THRESHOLD) return;
    s.moved = true;
    setDrag({ from: s.index, to: indexAt(e.clientY) });
  };

  const onPointerUp = (e: React.PointerEvent, id: string) => {
    const s = start.current;
    start.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDrag(null);
    if (!s) return;
    if (!s.moved) {
      onSelect(id);
      return;
    }
    const to = indexAt(e.clientY);
    if (to !== s.index) onMove(s.index, to);
  };

  return (
    <div className="projects">
      <div className="section-head">
        <span>{t("项目")}</span>
        <span className="section-actions">
          {onNewWindow && (
            <button className="icon-btn" title={t("新窗口(Ctrl+Shift+N);项目右键可以移到新窗口")} onClick={onNewWindow}>
              <AppWindow size={14} />
            </button>
          )}
          <button className="icon-btn" title={t("添加项目文件夹")} onClick={onAdd}>
            <Plus size={15} />
          </button>
        </span>
      </div>
      <div className="project-items" ref={list}>
        {projects.map((p, i) => (
          <div
            key={p.id}
            className={`project-item${p.id === activeId ? " active" : ""}${drag?.from === i ? " dragging" : ""}${
              drag && drag.to === i && drag.from !== i ? (drag.to < drag.from ? " drop-before" : " drop-after") : ""
            }`}
            title={p.path}
            onPointerDown={(e) => onPointerDown(e, i)}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerUp(e, p.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              onMenu(p.id, e.clientX, e.clientY);
            }}
          >
            <span className="avatar" style={{ background: avatarColor(p.name) }}>
              {p.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="project-name">{p.name}</span>
            {marks?.[p.id] && <span className={`status-dot ${marks[p.id]}`} />}
            <button
              className="icon-btn remove"
              title={t("从列表移除(不会删除文件)")}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(p.id);
              }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
