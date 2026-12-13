// 语言服务在界面这边的状态:各文件的报错、各服务的运行状态。数据都由后端事件推过来
import { useCallback, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { lspList, lspStop, uriToKey, uriToPath, type LspDiagnostic, type ServerStatus } from "../lib/lsp";

type DiagEvent = { server: string; pid: number; uri: string; diagnostics: LspDiagnostic[] };
type Entry = { pid: number; path: string; diags: LspDiagnostic[] };

export function useLsp(root: string | null) {
  const [entries, setEntries] = useState<Map<string, Entry>>(new Map());
  const [servers, setServers] = useState<Map<string, ServerStatus>>(new Map());
  /** 重启后加一,打开着的文件重新交给语言服务 */
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    void lspList().then((list) => setServers(new Map(list.map((s) => [s.key, s]))));
    const unDiag = listen<DiagEvent>("lsp-diagnostics", ({ payload }) => {
      setEntries((prev) => {
        const next = new Map(prev);
        const key = uriToKey(payload.uri);
        if (payload.diagnostics.length === 0) next.delete(key);
        else next.set(key, { pid: payload.pid, path: uriToPath(payload.uri), diags: payload.diagnostics });
        return next;
      });
    });
    const unStatus = listen<ServerStatus>("lsp-status", ({ payload }) => {
      setServers((prev) => {
        const cur = prev.get(payload.key);
        // 重启时旧进程晚到的「已停止」别盖掉新进程的状态
        if (payload.state === "exited" && cur && cur.pid !== payload.pid) return prev;
        return new Map(prev).set(payload.key, payload);
      });
      // 服务停了,这个进程报的错也作废(按进程号认:重启后的新进程 key 一样)
      if (payload.state !== "exited") return;
      setEntries((prev) => new Map([...prev].filter(([, e]) => e.pid !== payload.pid)));
    });
    return () => {
      void unDiag.then((f) => f());
      void unStatus.then((f) => f());
    };
  }, []);

  const diagnostics = useMemo(() => new Map([...entries].map(([k, e]) => [k, e.diags])), [entries]);

  const rootKey = root?.replace(/[\\/]+$/, "").toLowerCase() ?? null;

  /** 当前项目的报错按文件列出来,给「问题」弹窗和计数 */
  const projectFiles = useMemo(() => {
    if (!rootKey) return [];
    return [...entries]
      .filter(([k]) => k.startsWith(rootKey + "\\"))
      .map(([k, e]) => ({ key: k, path: e.path, diags: e.diags }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [entries, rootKey]);

  const counts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const f of projectFiles) {
      for (const d of f.diags) {
        if (d.severity === 1) errors++;
        if (d.severity === 2) warnings++;
      }
    }
    return { errors, warnings };
  }, [projectFiles]);

  const errorFiles = useMemo(
    () => new Set([...entries].filter(([, e]) => e.diags.some((d) => d.severity === 1)).map(([k]) => k)),
    [entries],
  );

  const projectServers = useMemo(
    () => [...servers.values()].filter((s) => !rootKey || s.root.replace(/[\\/]+$/, "").toLowerCase() === rootKey),
    [servers, rootKey],
  );

  const restart = useCallback(async (s: ServerStatus) => {
    await lspStop(s.key);
    setServers((prev) => {
      const next = new Map(prev);
      next.delete(s.key);
      return next;
    });
    setEpoch((e) => e + 1);
  }, []);

  const stop = useCallback((s: ServerStatus) => void lspStop(s.key), []);

  return { diagnostics, projectFiles, counts, errorFiles, projectServers, epoch, restart, stop };
}
