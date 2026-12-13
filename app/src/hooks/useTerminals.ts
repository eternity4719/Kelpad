// 各项目的终端标签:开、关、分屏、改标题。进程本身由 TerminalView 组件管(挂上就起,卸下就结束)
import { useCallback, useRef, useState } from "react";
import type { ShellInfo } from "../lib/api";
import type { TermTab } from "../components/TerminalPane";
import type { Slot } from "../components/TerminalView";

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

export function useTerminals(shells: ShellInfo[]) {
  const [terms, setTerms] = useState<Record<string, ProjectTerms>>({});
  const nextId = useRef(1);

  const patch = useCallback((pid: string, fn: (t: ProjectTerms) => ProjectTerms) => {
    setTerms((prev) => ({ ...prev, [pid]: fn(prev[pid] ?? EMPTY) }));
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

  const update = useCallback(
    (pid: string, id: number, change: Partial<TermTab>) =>
      patch(pid, (t) => ({ ...t, tabs: t.tabs.map((x) => (x.id === id ? { ...x, ...change } : x)) })),
    [patch],
  );

  const focus = useCallback((pid: string, id: number) => patch(pid, (t) => (t.focused === id ? t : { ...t, focused: id })), [patch]);

  const drop = useCallback((pid: string) => {
    setTerms((prev) => {
      const next = { ...prev };
      delete next[pid];
      return next;
    });
  }, []);

  return { terms, open, toggleSplit, activate, close, update, focus, drop };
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
