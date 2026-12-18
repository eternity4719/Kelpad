// 各项目的终端标签:开、关、分屏、改标题。进程本身由 TerminalView 组件管(挂上就起,卸下就结束)
import { useCallback, useRef, useState } from "react";
import type { ShellInfo } from "../lib/api";
import { TERMINAL_ID_BASE } from "../lib/ipc";
import type { TermTab } from "../components/TerminalPane";
import type { Slot } from "../components/TerminalView";
import { moveItem } from "./ui";

export type ProjectTerms = {
  tabs: TermTab[];
  /** 左边(不分屏时就是唯一显示的那个) */
  active: number | null;
  /** 分屏时右边那个 */
  split: number | null;
  /** 最后点过的那个 */
  focused: number | null;
};

const EMPTY: ProjectTerms = { tabs: [], active: null, split: null, focused: null };

/** 字段值比较:状态这种小对象按内容比 */
const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function useTerminals(shells: ShellInfo[]) {
  const [terms, setTerms] = useState<Record<string, ProjectTerms>>({});
  // 编号按窗口分段,和别的窗口开的(包括搬过来的)不撞
  const nextId = useRef(TERMINAL_ID_BASE + 1);

  const patch = useCallback((pid: string, fn: (t: ProjectTerms) => ProjectTerms) => {
    setTerms((prev) => {
      const old = prev[pid] ?? EMPTY;
      const next = fn(old);
      // 没变就返回原对象,React 跳过这次重渲染
      return next === old ? prev : { ...prev, [pid]: next };
    });
  }, []);

  const makeTab = useCallback(
    (shellId?: string, cwd?: string): TermTab | null => {
      const shell = shells.find((s) => s.id === shellId) ?? shells[0];
      if (!shell) return null;
      return { id: nextId.current++, shell: shell.id, label: shell.label, cwd };
    },
    [shells],
  );

  /** cwd 不给就开在项目根目录;label 是标签上的名字(不给用终端类型名)。返回新标签的 id */
  const open = useCallback(
    (pid: string, shellId?: string, cwd?: string, label?: string): number | null => {
      const tab = makeTab(shellId, cwd);
      if (!tab) return null;
      if (label) tab.label = label;
      patch(pid, (t) => {
        // 分屏时焦点在右边,新终端换到右边
        if (t.split !== null && t.focused === t.split) return { ...t, tabs: [...t.tabs, tab], split: tab.id, focused: tab.id };
        return { ...t, tabs: [...t.tabs, tab], active: tab.id, focused: tab.id };
      });
      return tab.id;
    },
    [makeTab, patch],
  );

  const toggleSplit = useCallback(
    (pid: string) => {
      setTerms((prev) => {
        const t = prev[pid] ?? EMPTY;
        if (t.split !== null) return { ...prev, [pid]: { ...t, split: null, focused: t.active } };
        const tab = makeTab();
        if (!tab) return prev;
        if (t.active === null) return { ...prev, [pid]: { ...t, tabs: [...t.tabs, tab], active: tab.id, focused: tab.id } };
        return { ...prev, [pid]: { ...t, tabs: [...t.tabs, tab], split: tab.id, focused: tab.id } };
      });
    },
    [makeTab],
  );

  const activate = useCallback(
    (pid: string, id: number) =>
      patch(pid, (t) => {
        if (id === t.active || id === t.split) return { ...t, focused: id };
        // 分屏时点了别的标签:换掉焦点那一边
        if (t.split !== null && t.focused === t.split) return { ...t, split: id, focused: id };
        return { ...t, active: id, focused: id };
      }),
    [patch],
  );

  const close = useCallback(
    (pid: string, id: number) =>
      patch(pid, (t) => {
        const idx = t.tabs.findIndex((x) => x.id === id);
        const tabs = t.tabs.filter((x) => x.id !== id);
        if (id === t.split) return { ...t, tabs, split: null, focused: t.active };
        if (id === t.active) {
          // 关了左边:分屏的话右边挪过来,不分屏就选旁边那个
          const active = t.split ?? tabs[Math.min(idx, tabs.length - 1)]?.id ?? null;
          return { ...t, tabs, active, split: null, focused: active };
        }
        return { ...t, tabs };
      }),
    [patch],
  );

  /** 改一个标签的字段;值都没变(终端标题这类每次输出都可能重设一遍)就原样返回,不触发整个界面重渲染 */
  const update = useCallback(
    (pid: string, id: number, change: Partial<TermTab>) =>
      patch(pid, (t) => {
        const tab = t.tabs.find((x) => x.id === id);
        const keys = Object.keys(change) as (keyof TermTab)[];
        if (!tab || keys.every((k) => sameValue(tab[k], change[k]))) return t;
        return { ...t, tabs: t.tabs.map((x) => (x === tab ? { ...x, ...change } : x)) };
      }),
    [patch],
  );

  /** 拖动标签换位置 */
  const move = useCallback((pid: string, from: number, to: number) => patch(pid, (t) => ({ ...t, tabs: moveItem(t.tabs, from, to) })), [patch]);

  const focus = useCallback((pid: string, id: number) => patch(pid, (t) => (t.focused === id ? t : { ...t, focused: id })), [patch]);

  const drop = useCallback((pid: string) => {
    setTerms((prev) => {
      const next = { ...prev };
      delete next[pid];
      return next;
    });
  }, []);

  /** 收下从别的窗口搬过来的一整套终端(标签带 moved,挂上时接上原来的进程) */
  const adopt = useCallback((pid: string, t: ProjectTerms) => setTerms((prev) => ({ ...prev, [pid]: t })), []);

  return { terms, open, toggleSplit, activate, close, update, move, focus, drop, adopt };
}

export function slotOf(t: ProjectTerms, id: number, isActiveProject: boolean): Slot {
  if (!isActiveProject) return null;
  if (t.split !== null) {
    if (id === t.active) return "left";
    if (id === t.split) return "right";
    return null;
  }
  return id === t.active ? "full" : null;
}
