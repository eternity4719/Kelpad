// 侧栏上半:项目列表。点一下切过去,目录树、代码、终端整套跟着换;按住拖动可以排序
import { AppWindow, Plus, X } from "lucide-react";
import type { Project } from "../lib/state";
import { t } from "../lib/i18n";
import { useDragSort } from "../hooks/ui";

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
  /** 拖分隔条定下的高度(像素);没拖过是 null,按内容撑开、最多占侧栏四成 */
  height?: number | null;
};

/** 名字首字母配个固定颜色,一眼认出是哪个项目 */
const PALETTE = ["#34d399", "#60a5fa", "#f472b6", "#fbbf24", "#a78bfa", "#f87171", "#22d3ee", "#fb923c"];

function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function ProjectList({ projects, activeId, onSelect, onAdd, onRemove, onMove, onMenu, onNewWindow, marks, height }: Props) {
  const sort = useDragSort("y", onMove);

  return (
    <div className={`projects${height ? " sized" : ""}`} style={height ? { height } : undefined}>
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
      <div className="project-items" ref={sort.list}>
        {projects.map((p, i) => (
          <div
            key={p.id}
            className={`project-item${p.id === activeId ? " active" : ""}${sort.mark(i)}`}
            title={p.path}
            {...sort.bind(i, () => onSelect(p.id))}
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
