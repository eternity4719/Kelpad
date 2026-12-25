// 中间:终端标签页。「+」开默认终端,旁边的小箭头选别的(PowerShell 7 / 命令提示符 / Git Bash)。
// 设置成「和终端同一排标签」时,打开的文件也排在这里(终端标签后面),点了中间显示代码
import { useCallback, useRef, useState } from "react";
import { ChevronDown, Columns2, FileCode2, Plus, SquareTerminal, X } from "lucide-react";
import type { ShellInfo } from "../lib/api";
import type { MovedTerminal } from "../lib/termRegistry";
import { t } from "../lib/i18n";
import { useDragSort, useTabBar, type DragSort } from "../hooks/ui";
import { ContextMenu } from "./ContextMenu";
import { Splitter } from "./Splitter";

export type TermTab = {
  id: number;
  shell: string;
  label: string;
  title?: string;
  exited?: boolean;
  /** 不在项目根目录开的(目录树右键「在这里开终端」) */
  cwd?: string;
  /** AI 经 MCP 标的状态:进行中 / 完成 / 出错 + 一句话;完成、出错在用户点开这个标签后清掉 */
  status?: TermStatus;
  /** 从别的窗口搬过来的:进程还在后端跑,先把原来的屏幕画上再接上它(不另开 shell) */
  moved?: MovedTerminal;
};

export type TermStatus = { state: "running" | "done" | "error"; message?: string };

/**
 * 程序设的终端标题:Claude Code 这类会设成有意义的名字,照用;
 * shell 自己设的是「管理员: C:\Windows\...\powershell.exe」这种路径,换回终端类型名
 */
function tabTitle(tab: TermTab): string {
  const title = tab.title?.replace(/^(管理员|Administrator)\s*[:：]\s*/, "").trim();
  // 终端类型名是后端给的中文(「命令提示符」),按界面语言换
  if (!title || /[\\/][^\\/]+\.exe$/i.test(title) || /^[a-z]:\\/i.test(title)) return t(tab.label);
  return title;
}

type Props = {
  tabs: TermTab[];
  activeId: number | null;
  /** 分屏时右边那个 */
  splitId: number | null;
  /** 分屏时最后点的是哪个 */
  focusedId: number | null;
  shells: ShellInfo[];
  onActivate: (id: number) => void;
  onNew: (shell?: string) => void;
  onClose: (id: number) => void;
  onToggleSplit: () => void;
  /** 拖动终端标签换位置 */
  onMoveTab: (from: number, to: number) => void;
  /** 「和终端同一排标签」时拖动文件标签换位置 */
  onMoveFile?: (from: number, to: number) => void;
  /** 「和终端同一排标签」时打开的文件,排在终端标签后面;弹窗模式不传 */
  files?: FileTab[];
  /** 现在中间显示的是这个文件(null = 显示终端) */
  shownFile?: string | null;
  onShowFile?: (path: string) => void;
  onCloseFile?: (path: string) => void;
  /** 分屏时左边占的比例,拖中间的分隔条改 */
  splitRatio: number;
  onSplitRatio: (r: number) => void;
  children: React.ReactNode;
};

export type FileTab = { path: string; name: string; title: string };

export function TerminalPane(props: Props) {
  const { tabs, activeId, splitId, focusedId, shells, onActivate, onNew, onClose, onToggleSplit, children } = props;
  const { files = [], shownFile = null, onShowFile, onCloseFile, splitRatio } = props;
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragBase = useRef(0);
  /** 显示文件时终端标签都不算「当前」 */
  const termShown = shownFile === null;
  /** 终端类型菜单弹在哪(小箭头按钮的左下角),null = 没开 */
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  /** 按下小箭头时菜单是不是开着:按下那一刻菜单就自己收了,不记的话点第二下又弹出来 */
  const menuWasOpen = useRef(false);
  const closeMenu = useCallback(() => setMenu(null), []);
  const termSort = useDragSort("x", props.onMoveTab);
  const fileSort = useDragSort("x", (from, to) => props.onMoveFile?.(from, to));
  const bar = useTabBar(shownFile ?? `${activeId}/${splitId}/${focusedId}`);

  return (
    <div className="terminal-pane">
      <div className={`tabs term-tabs${termShown && splitId !== null ? " split" : ""}`} {...bar}>
        {/* 终端标签、文件标签各自拖动排序,不混在一起 */}
        <div className="tab-group" ref={termSort.list}>
          {tabs.map((tab, i) => (
            <div
              key={tab.id}
              className={`tab${termShown && (tab.id === activeId || tab.id === splitId) ? " active" : ""}${termShown && splitId !== null && tab.id === focusedId ? " focused" : ""}${tab.exited ? " exited" : ""}${termSort.mark(i)}`}
              title={tab.status?.message ? `${tabTitle(tab)}\n${tab.status.message}` : tabTitle(tab)}
              {...termSort.bind(i, () => onActivate(tab.id))}
              onAuxClick={(e) => e.button === 1 && onClose(tab.id)}
            >
              <SquareTerminal size={13} className="tab-icon" />
              {tab.status && <span className={`status-dot ${tab.status.state}`} />}
              <span className="tab-name">{tabTitle(tab)}</span>
              <button
                className="tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="tab-group" ref={fileSort.list}>
          {files.map((f, i) => (
            <FileTabItem
              key={f.path}
              className="file-tab"
              icon
              name={f.name}
              title={f.title}
              active={f.path === shownFile}
              sort={fileSort}
              index={i}
              onShow={() => onShowFile?.(f.path)}
              onClose={() => onCloseFile?.(f.path)}
            />
          ))}
        </div>
        <div className="new-term">
          <button className="icon-btn" title={t("新开终端 (Ctrl+Shift+T)")} onClick={() => onNew()}>
            <Plus size={15} />
          </button>
          <button
            className="icon-btn narrow"
            title={t("选择终端类型")}
            onPointerDown={() => (menuWasOpen.current = menu !== null)}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu(menuWasOpen.current ? null : { x: r.left, y: r.bottom + 4 });
              menuWasOpen.current = false;
            }}
          >
            <ChevronDown size={13} />
          </button>
          <button
            className={`icon-btn${splitId !== null ? " on" : ""}`}
            title={splitId !== null ? t("取消分屏") : t("左右分屏(右边新开一个终端)")}
            onClick={onToggleSplit}
          >
            <Columns2 size={14} />
          </button>
        </div>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={shells.map((s) => ({ label: t(s.label), icon: <SquareTerminal size={14} />, onClick: () => onNew(s.id) }))}
        />
      )}
      <div
        className={`terminal-body${splitId !== null ? " split" : ""}`}
        style={{ "--split": `${splitRatio * 100}%` } as React.CSSProperties}
        ref={bodyRef}
      >
        {children}
        {splitId !== null && (
          <div className="term-split-bar">
            <Splitter
              onStart={() => (dragBase.current = splitRatio)}
              onDrag={(d) => {
                const w = bodyRef.current?.clientWidth || 1;
                // 两边都至少留两成
                props.onSplitRatio(Math.min(0.8, Math.max(0.2, dragBase.current + d / w)));
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** 一个文件标签:点了显示、中键或右边的叉关掉、按住拖动换位置。代码窗顶上那排、「和终端同一排标签」时终端那排共用 */
export function FileTabItem(p: {
  name: string;
  title: string;
  active: boolean;
  /** 前面画个文件图标(和终端标签混排时区分) */
  icon?: boolean;
  className?: string;
  /** 这排标签的拖动排序,index 是自己在这排里的位置 */
  sort: DragSort;
  index: number;
  onShow: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className={`tab${p.className ? ` ${p.className}` : ""}${p.active ? " active" : ""}${p.sort.mark(p.index)}`}
      title={p.title}
      {...p.sort.bind(p.index, p.onShow)}
      onAuxClick={(e) => e.button === 1 && p.onClose()}
    >
      {p.icon && <FileCode2 size={13} className="tab-icon" />}
      <span className="tab-name">{p.name}</span>
      <button
        className="tab-close"
        title={t("关闭这个文件 (Ctrl+W)")}
        onClick={(e) => {
          e.stopPropagation();
          p.onClose();
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}
