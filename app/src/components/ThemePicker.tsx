// 选主题(和 Zed 的主题选择一样):输字筛选,上下键挑,挑到哪个整个界面就先换成哪个看效果;
// 回车定下来并保存,Esc / 点外面恢复原来的。Ctrl+K Ctrl+T 或设置里打开
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Moon, Sun } from "lucide-react";
import { Modal } from "./Modal";
import { allThemes, applyTheme, loadCustomThemes, themeById } from "../lib/themes";
import { t } from "../lib/i18n";
import { moveSelection, useScrollToSelected } from "../hooks/ui";
import type { Theme } from "../lib/themes";

type Props = {
  /** 现在用的主题 id(null = 默认) */
  current: string | null;
  /** 回车选定 */
  onPick: (id: string) => void;
  onClose: () => void;
};

export function ThemePicker({ current, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [themes, setThemes] = useState(allThemes);
  const [sel, setSel] = useState(() => Math.max(0, themes.indexOf(themeById(current))));
  const list = useRef<HTMLDivElement>(null);
  /** 回车选定后关掉时别再恢复成原来的 */
  const picked = useRef(false);

  // 打开时重读 settings.json 里自己加的主题:改完不用重启,再打开一次就有
  useEffect(() => {
    void loadCustomThemes().then(() => setThemes(allThemes()));
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? themes.filter((th) => th.name.toLowerCase().includes(q)) : themes;
  }, [query, themes]);

  // 挑到哪个先换成哪个看效果
  const hovered = results[sel];
  useEffect(() => {
    if (hovered) applyTheme(hovered.id);
  }, [hovered?.id]);

  useScrollToSelected(list, sel);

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
            if (moveSelection(e, results.length, setSel)) return;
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
              <ThemeSwatches theme={th} />
              {th.id === currentId && <Check size={14} className="theme-current" />}
            </div>
          ))}
          {results.length === 0 && <div className="panel-empty">{t("没有匹配的主题")}</div>}
        </div>
      </div>
    </Modal>
  );
}

/** 主题的几个代表色:底色、强调色、品红、绿、蓝(设置里的主题按钮、主题列表共用) */
export function ThemeSwatches({ theme }: { theme: Theme }) {
  const p = theme.palette;
  return (
    <span className="theme-swatches">
      {[p.bg, p.accent, p.magenta, p.green, p.blue].map((c, k) => (
        <i key={k} style={{ background: c }} />
      ))}
    </span>
  );
}
