// 界面上几处重复的小交互:点外面收起、复制后显示「已复制」、列表上下键选择、拖动排序、标签栏滚动
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { cssPx } from "../lib/appearance";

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

/** 按下后移动超过这么多像素才算拖动,不然就是点击 */
const DRAG_THRESHOLD = 4;

/** 把第 from 项挪到第 to 项的位置(返回新数组) */
export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  const next = [...arr];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export type DragSort = ReturnType<typeof useDragSort>;

/** 按下时量好的位置(拖的过程中条目都套着位移,再量就不准了) */
type DragStart = {
  index: number;
  pos: number;
  moved: boolean;
  /** 各条目中线 */
  mids: number[];
  /** 被拖那项的前沿、后沿(横着是左右,竖着是上下) */
  lo: number;
  hi: number;
  /** 被拖那项的宽(横着)或高(竖着),别的条目让位就挪这么多 */
  size: number;
  /** 被拖那项最多能挪到哪(不出这一排) */
  min: number;
  max: number;
  /** 按下时这一排有几项:拖的中途变了(终端退出关了标签、MCP 新开了终端),记下的序号就对不上了 */
  count: number;
};

/**
 * 按住拖动排序(项目列表竖着拖,标签横着拖),和 IDEA 一样被拖的那项浮起来跟着鼠标走,别的实时让位,松手才调 onMove 落定;没拖动就是点击。
 * 用指针事件自己做:Tauri 开了「拖文件进窗口」,Windows 上网页自带的拖放就不能用了。
 * list 挂在条目的直接父元素上(终端那排混着文件标签,各包一层 display: contents 的 .tab-group);
 * bind 给的事件和 style(位移)展开到条目上,mark 给的类名加到条目上
 */
export function useDragSort(axis: "x" | "y", onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<{ from: number; to: number; offset: number; size: number } | null>(null);
  const start = useRef<DragStart | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const posOf = (e: React.PointerEvent) => (axis === "x" ? e.clientX : e.clientY);
  const translate = axis === "x" ? "translateX" : "translateY";

  /**
   * 被拖那项挪了 offset 之后落在第几位:后面的条目,被拖那项的后沿越过它的中线就换到前面;前面的条目,前沿退过它的中线就换到后面。
   * 不能拿两边中线比:长标签最多只能挪到这一排的尽头,中线够不着旁边短标签的中线,往那边就永远换不过去
   */
  const indexAt = (s: DragStart, offset: number) =>
    s.mids.filter((m, i) => (i < s.index ? m < s.lo + offset : i > s.index && m < s.hi + offset)).length;

  /** 按下后挪了多少(限制在这一排里) */
  const offsetOf = (s: DragStart, e: React.PointerEvent) => Math.max(s.min, Math.min(s.max, posOf(e) - s.pos));

  /** 这一排的条目数和按下时不一样了 */
  const changed = (s: DragStart) => (list.current?.children.length ?? 0) !== s.count;

  /** 放弃这次拖动,条目回原位 */
  const cancel = () => {
    start.current = null;
    setDrag(null);
  };

  /** 第 index 项的位移:被拖的跟着鼠标,落点和原位之间的往回让一格 */
  const styleOf = (index: number): React.CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `${translate}(${cssPx(drag.offset)}px)`, position: "relative", zIndex: 2 };
    const between = drag.from < drag.to ? index > drag.from && index <= drag.to : index >= drag.to && index < drag.from;
    const shift = cssPx(drag.from < drag.to ? -drag.size : drag.size);
    // 只在拖的时候带过渡:松手那一下位移和排序同时变,不能再动画一次
    return { transform: between ? `${translate}(${shift}px)` : undefined, transition: "transform 120ms ease" };
  };

  const bind = (index: number, onClick: () => void) => ({
    style: styleOf(index),
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      const rects = ([...(list.current?.children ?? [])] as HTMLElement[]).map((el) => el.getBoundingClientRect());
      const lo = (r: DOMRect) => (axis === "x" ? r.left : r.top);
      const hi = (r: DOMRect) => (axis === "x" ? r.right : r.bottom);
      const me = rects[index];
      start.current = {
        index,
        pos: posOf(e),
        moved: false,
        mids: rects.map((r) => (lo(r) + hi(r)) / 2),
        lo: lo(me),
        hi: hi(me),
        size: hi(me) - lo(me),
        min: lo(rects[0]) - lo(me),
        max: hi(rects[rects.length - 1]) - hi(me),
        count: rects.length,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (!s) return;
      // 左键已经松了却没收到松开(拖到一半切走了窗口),或者条目数变了:作废,不然标签一直浮着、鼠标划过还跟着走
      if (!(e.buttons & 1) || changed(s)) {
        cancel();
        return;
      }
      if (!s.moved && Math.abs(posOf(e) - s.pos) < DRAG_THRESHOLD) return;
      s.moved = true;
      const offset = offsetOf(s, e);
      setDrag({ from: s.index, to: indexAt(s, offset), offset, size: s.size });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      cancel();
      if (!s) return;
      if (!s.moved) {
        onClick();
        return;
      }
      if (changed(s)) return;
      const to = indexAt(s, offsetOf(s, e));
      if (to !== s.index) onMove(s.index, to);
    },
    onPointerCancel: cancel,
    // 捕获被系统收走(切窗口、弹出系统对话框)时不一定有 pointercancel;正常松手后也会来一次,那时 start 已清空,不影响
    onLostPointerCapture: () => start.current && cancel(),
  });

  /** 被拖的那项加 dragging(浮起来的样子) */
  const mark = (index: number) => (drag?.from === index ? " dragging" : "");

  return { list, bind, mark };
}

/**
 * 标签多到一排放不下时:切到哪个就把哪个滚进可见范围(active 变了就滚),滚轮左右滚(滚动条是藏着的)。
 * 返回的两项展开到 .tabs 上
 */
export function useTabBar(active: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 分屏时两个标签都是 active,滚到有焦点的那个
    const tab = ref.current?.querySelector(".tab.focused") ?? ref.current?.querySelector(".tab.active");
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // 触摸板横着滑、按着 Shift 滚的,浏览器自己会横着滚
    if (e.deltaX === 0) e.currentTarget.scrollLeft += e.deltaY;
  };
  return { ref, onWheel };
}

/** 选中项滚进可见范围(列表元素的第 sel 个子元素) */
export function useScrollToSelected(list: RefObject<HTMLElement | null>, sel: number, active = true) {
  useEffect(() => {
    if (active) list.current?.children[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel, active, list]);
}
