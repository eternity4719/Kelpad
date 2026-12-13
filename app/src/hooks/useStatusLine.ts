// 自定义状态栏:按设置里的间隔跑 settings.json 的 statusLine 命令(后端 core/src/statusline.rs),
// 拿第一行输出给状态栏显示。没配的话隔 10 秒再看一眼设置(设置文件改了不用重启)
import { useEffect, useState } from "react";
import { call } from "../lib/ipc";

type Result = { text: string | null; interval: number; error: string | null } | null;

export type StatusLineState = { text: string | null; error: string | null } | null;

const RECHECK_MS = 10_000;

export function useStatusLine(root: string | null, projectName: string | null, file: string | null): StatusLineState {
  const [state, setState] = useState<StatusLineState>(null);

  useEffect(() => {
    if (!root) {
      setState(null);
      return;
    }
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      let next = RECHECK_MS;
      try {
        const r = await call<Result>("statusline", { root, input: { project: { name: projectName, path: root }, file } });
        if (stopped) return;
        // 内容没变(大多数时候)就不换对象,状态栏和整个界面不跟着重渲染
        setState((old) => (r ? (old?.text === r.text && old?.error === r.error ? old : { text: r.text, error: r.error }) : null));
        if (r) next = r.interval * 1000;
      } catch {
        if (stopped) return;
        setState(null);
      }
      timer = window.setTimeout(() => void tick(), next);
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [root, projectName, file]);

  return state;
}
