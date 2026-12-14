// 中间:终端标签页。「+」开默认终端,旁边的小箭头选别的(PowerShell 7 / 命令提示符 / Git Bash)。
// 设置成「和终端同一排标签」时,打开的文件也排在这里(终端标签后面),点了中间显示代码
import { useRef, useState } from "react";
import { ChevronDown, Columns2, FileCode2, Plus, SquareTerminal, X } from "lucide-react";
import type { ShellInfo } from "../lib/api";
import type { MovedTerminal } from "../lib/termRegistry";
import { t } from "../lib/i18n";
import { useClickOutside } from "../hooks/ui";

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
  /** 「和终端同一排标签」时打开的文件,排在终端标签后面;弹窗模式不传 */
  files?: FileTab[];
  /** 现在中间显示的是这个文件(null = 显示终端) */
  shownFile?: string | null;
  onShowFile?: (path: string) => void;
  onCloseFile?: (path: string) => void;
  children: React.ReactNode;
};

export type FileTab = { path: string; name: string; title: string };

export function TerminalPane(props: Props) {
  const { tabs, activeId, splitId, focusedId, shells, onActivate, onNew, onClose, onToggleSplit, children } = props;
  const { files = [], shownFile = null, onShowFile, onCloseFile } = props;
  /** 显示文件时终端标签都不算「当前」 */
  const termShown = shownFile === null;
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, menu, () => setMenu(false));

  return (
    <div className="terminal-pane">
      <div className="tabs term-tabs">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab${termShown && (tab.id === activeId || tab.id === splitId) ? " active" : ""}${termShown && splitId !== null && tab.id === focusedId ? " focused" : ""}${tab.exited ? " exited" : ""}`}
            title={tab.status?.message ? `${tabTitle(tab)}\n${tab.status.message}` : tabTitle(tab)}
            onClick={() => onActivate(tab.id)}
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
        {files.map((f) => (
          <FileTabItem
            key={f.path}
            className="file-tab"
            icon
            name={f.name}
            title={f.title}
            active={f.path === shownFile}
            onShow={() => onShowFile?.(f.path)}
            onClose={() => onCloseFile?.(f.path)}
          />
        ))}
        <div className="new-term" ref={menuRef}>
          <button className="icon-btn" title={t("新开终端 (Ctrl+Shift+T)")} onClick={() => onNew()}>
            <Plus size={15} />
          </button>
          <button className="icon-btn narrow" title={t("选择终端类型")} onClick={() => setMenu((m) => !m)}>
            <ChevronDown size={13} />
          </button>
          <button
            className={`icon-btn${splitId !== null ? " on" : ""}`}
            title={splitId !== null ? t("取消分屏") : t("左右分屏(右边新开一个终端)")}
            onClick={onToggleSplit}
          >
            <Columns2 size={14} />
          </button>
          {menu && (
            <div className="dropdown">
              {shells.map((s) => (
                <div
                  key={s.id}
                  className="dropdown-item"
                  onClick={() => {
                    setMenu(false);
                    onNew(s.id);
                  }}
                >
                  {t(s.label)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={`terminal-body${splitId !== null ? " split" : ""}`}>{children}</div>
    </div>
  );
}

/** 一个文件标签:点了显示、中键或右边的叉关掉。代码窗顶上那排、「和终端同一排标签」时终端那排共用 */
export function FileTabItem(p: {
  name: string;
  title: string;
  active: boolean;
  /** 前面画个文件图标(和终端标签混排时区分) */
  icon?: boolean;
  className?: string;
  onShow: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className={`tab${p.className ? ` ${p.className}` : ""}${p.active ? " active" : ""}`}
      title={p.title}
      onClick={p.onShow}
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
