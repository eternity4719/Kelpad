// 界面上几处重复的小交互:点外面收起、复制后显示「已复制」、列表上下键选择
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** active 时点到 ref 外面就调 onOutside(下拉菜单、右键菜单收起) */
export function useClickOutside(ref: RefObject<HTMLElement | null>, active: boolean, onOutside: () => void) {
  const cb = useRef(onOutside);
  cb.current = onOutside;
  useEffect(() => {
    if (!active) return;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) cb.current();
    };
    window.addEventListener("mousedown", down);
    return () => window.removeEventListener("mousedown", down);
  }, [active, ref]);
}

/** 复制到剪贴板,之后 1.2 秒内 copied 为真(按钮上显示「已复制」) */
export function useCopy(): [boolean, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = useCallback(async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1200);
  }, []);
  return [copied, copy];
}

/** 上下键在 count 项里移动选中项;是上下键就拦下并返回 true */
export function moveSelection(e: React.KeyboardEvent, count: number, setSel: (f: (s: number) => number) => void): boolean {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return false;
  e.preventDefault();
  const step = e.key === "ArrowDown" ? 1 : -1;
  setSel((s) => Math.max(0, Math.min(count - 1, s + step)));
  return true;
}

/** 选中项滚进可见范围(列表元素的第 sel 个子元素) */
export function useScrollToSelected(list: RefObject<HTMLElement | null>, sel: number, active = true) {
  useEffect(() => {
    if (active) list.current?.children[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel, active, list]);
}
