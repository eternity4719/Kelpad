// 中间下半:终端标签页。「+」开默认终端,旁边的小箭头选别的(PowerShell 7 / 命令提示符 / Git Bash)
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Columns2, Plus, SquareTerminal, X } from "lucide-react";
import type { ShellInfo } from "../lib/api";
import { t } from "../lib/i18n";

export type TermTab = {
  id: number;
  shell: string;
  label: string;
  title?: string;
  exited?: boolean;
  /** 不在项目根目录开的(目录树右键「在这里开终端」) */
  cwd?: string;
};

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
  children: React.ReactNode;
};

export function TerminalPane(props: Props) {
  const { tabs, activeId, splitId, focusedId, shells, onActivate, onNew, onClose, onToggleSplit, children } = props;
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  return (
    <div className="terminal-pane">
      <div className="tabs term-tabs">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab${tab.id === activeId || tab.id === splitId ? " active" : ""}${splitId !== null && tab.id === focusedId ? " focused" : ""}${tab.exited ? " exited" : ""}`}
            title={tabTitle(tab)}
            onClick={() => onActivate(tab.id)}
            onAuxClick={(e) => e.button === 1 && onClose(tab.id)}
          >
            <SquareTerminal size={13} className="tab-icon" />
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
