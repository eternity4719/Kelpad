// 选主题(和 Zed 的主题选择一样):输字筛选,上下键挑,挑到哪个整个界面就先换成哪个看效果;
// 回车定下来并保存,Esc / 点外面恢复原来的。Ctrl+K Ctrl+T 或设置里打开
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Moon, Sun } from "lucide-react";
import { Modal } from "./Modal";
import { applyTheme, THEMES, themeById } from "../lib/themes";
import { t } from "../lib/i18n";

type Props = {
  /** 现在用的主题 id(null = 默认) */
  current: string | null;
  /** 回车选定 */
  onPick: (id: string) => void;
  onClose: () => void;
};

export function ThemePicker({ current, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(() => Math.max(0, THEMES.indexOf(themeById(current))));
  const list = useRef<HTMLDivElement>(null);
  /** 回车选定后关掉时别再恢复成原来的 */
  const picked = useRef(false);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? THEMES.filter((th) => th.name.toLowerCase().includes(q)) : THEMES;
  }, [query]);

  // 挑到哪个先换成哪个看效果
  const hovered = results[sel];
  useEffect(() => {
    if (hovered) applyTheme(hovered.id);
  }, [hovered?.id]);

  useEffect(() => {
    list.current?.children[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  // 关掉(Esc、点外面)没选:换回原来的
  useEffect(
    () => () => {
      if (!picked.current) applyTheme(current);
    },
    [],
  );

  const pick = (i: number) => {
    const th = results[i];
    if (!th) return;
    picked.current = true;
    onPick(th.id);
    onClose();
  };

  const currentId = themeById(current).id;

  return (
    <Modal title="" bare onClose={onClose} width="480px" height="auto">
      <div className="picker quick-open">
        <input
          className="picker-input"
          autoFocus
          placeholder={t("选择主题…(上下键预览,回车确定,Esc 取消)")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(results.length - 1, s + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(0, s - 1));
            }
            if (e.key === "Enter") pick(sel);
          }}
        />
        <div className="picker-list" ref={list}>
          {results.map((th, i) => (
            <div
              key={th.id}
              className={`picker-item theme-item${i === sel ? " selected" : ""}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => pick(i)}
            >
              {th.dark ? <Moon size={14} /> : <Sun size={14} />}
              <span className="theme-name">{th.name}</span>
              <span className="theme-swatches">
                {[th.palette.bg, th.palette.accent, th.palette.magenta, th.palette.green, th.palette.blue].map((c, k) => (
                  <i key={k} style={{ background: c }} />
                ))}
              </span>
              {th.id === currentId && <Check size={14} className="theme-current" />}
            </div>
          ))}
          {results.length === 0 && <div className="panel-empty">{t("没有匹配的主题")}</div>}
        </div>
      </div>
    </Modal>
  );
}
