// 字体选择框:能直接输入,也能从下拉里挑本机字体。下拉是自己画的(浏览器自带的 datalist 在 WebView2 里是白底系统样式,
// 和深色界面不搭),每个字体名用它自己的字体显示;上下键选、回车定、Esc 收起
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { t } from "../lib/i18n";

type Props = {
  value: string | null;
  placeholder: string;
  fonts: string[];
  onChange: (font: string | null) => void;
};

const MAX_SHOWN = 300;

export function FontPicker({ value, placeholder, fonts, onChange }: Props) {
  const [open, setOpen] = useState(false);
  /** 正在输入的过滤词;刚打开时为空,列出全部 */
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});

  // 下拉用固定定位贴着输入框:放在弹窗里会被弹窗边缘裁掉;下面放不下就往上开
  useEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const height = 280;
    const below = window.innerHeight - r.bottom;
    const up = below < height + 12 && r.top > below;
    setPos({
      left: r.left,
      width: r.width,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      maxHeight: Math.min(height, (up ? r.top : below) - 12),
    });
  }, [open]);

  // 第一项固定是「默认」(清空)
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = q ? fonts.filter((f) => f.toLowerCase().includes(q)) : fonts;
    return [null, ...matched.slice(0, MAX_SHOWN)];
  }, [fonts, query]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  // 打开时选中当前值那一项
  useEffect(() => {
    if (!open || query) return;
    const idx = value ? items.indexOf(value) : 0;
    setSel(Math.max(0, idx));
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel, open]);

  const pick = (font: string | null) => {
    onChange(font);
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setSel((s) => Math.max(0, Math.min(items.length - 1, s + (e.key === "ArrowDown" ? 1 : -1))));
      return;
    }
    if (e.key === "Enter" && open) {
      e.preventDefault();
      pick(items[sel] ?? null);
      return;
    }
    // 先收下拉,别把整个设置弹窗关了(弹窗看到 defaultPrevented 就不关)
    if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="font-picker" ref={box}>
      <input
        className="picker-input font-input"
        placeholder={placeholder}
        value={value ?? ""}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setSel(e.target.value ? 1 : 0);
          setOpen(true);
          onChange(e.target.value || null);
        }}
        onKeyDown={onKeyDown}
      />
      <button className="font-picker-arrow" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="font-list" ref={list} style={pos}>
          {items.map((font, i) => (
            <div
              key={font ?? "(默认)"} // i18n-ignore 只是 React 的 key
              className={`font-item${i === sel ? " selected" : ""}${font === value || (!font && !value) ? " current" : ""}`}
              onMouseEnter={() => setSel(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(font)}
              style={font ? { fontFamily: `"${font}", sans-serif` } : undefined}
            >
              {font ?? placeholder}
            </div>
          ))}
          {items.length === 1 && <div className="font-empty">{t("本机没有叫这个的字体,照样能用:没装会退回默认")}</div>}
        </div>
      )}
    </div>
  );
}
