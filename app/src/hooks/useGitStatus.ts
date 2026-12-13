// 当前项目的 git status:每 3 秒、窗口切回来、做完操作后各查一次;
// 顺便算出目录树要的标记(哪些文件改了、哪些文件夹里有改动)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { absPath, gitStatus, type GitStatus } from "../lib/git";
import { lastSep } from "../lib/api";

const POLL_MS = 3000;

export function useGitStatus(root: string | null) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const current = useRef(root);
  current.current = root;
  const lastJson = useRef("");
  /** 每次查加一:做完操作马上查和定时查撞在一起时,先发出去的晚回来不能盖掉后发的 */
  const seq = useRef(0);

  const refresh = useCallback(() => {
    if (!root) return;
    const mine = ++seq.current;
    gitStatus(root)
      .then((s) => {
        if (current.current !== root || mine !== seq.current) return;
        const json = JSON.stringify(s);
        // 没变就不触发重渲染
        if (json === lastJson.current) return;
        lastJson.current = json;
        setStatus(s);
      })
      .catch(() => {
        if (current.current === root && mine === seq.current) setStatus(null);
      });
  }, [root]);

  useEffect(() => {
    lastJson.current = "";
    setStatus(null);
    if (!root) return;
    refresh();
    const timer = window.setInterval(() => document.hasFocus() && refresh(), POLL_MS);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [root, refresh]);

  const { marks, dirs } = useMemo(() => {
    const marks = new Map<string, string>();
    const dirs = new Set<string>();
    if (!root || !status?.isRepo) return { marks, dirs };
    const rootKey = root.replace(/[\\/]+$/, "").toLowerCase();
    for (const f of status.files) {
      const key = absPath(root, f.path).toLowerCase();
      const letter = f.index === "?" ? "U" : f.worktree !== " " ? f.worktree : f.index;
      marks.set(key, letter);
      // 往上每一层文件夹都标「里面有改动」
      let dir = key.slice(0, lastSep(key));
      while (dir.length > rootKey.length && !dirs.has(dir)) {
        dirs.add(dir);
        dir = dir.slice(0, lastSep(dir));
      }
    }
    return { marks, dirs };
  }, [root, status]);

  return { status, refresh, marks, dirs };
}
