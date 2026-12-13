// MCP 的工具在界面这边执行:后端收到 AI 的调用转成 `mcp-request` 事件,这里做完调 `mcp_reply` 回结果。
// 工具定义和说明在 core/src/mcp.rs。只能往 AI 自己开的终端里输入、只能关它自己开的(mcpOwned);读屏幕哪个都行
import { useEffect, useRef } from "react";
import { call, IS_TAURI, listen, ptyWrite } from "../lib/ipc";
import { fileMtime, isUnder, pathIsDir } from "../lib/api";
import { bracketedPaste, mcpOwned, readScreen, setStartupCommand } from "../lib/termRegistry";
import type { ProjectTerms } from "./useTerminals";
import type { TermStatus } from "../components/TerminalPane";

type Project = { id: string; name: string; path: string };

export type McpContext = {
  projects: Project[];
  activeId: string | null;
  /** 项目不在列表里就加上;activate = 顺便切过去。返回项目 id */
  ensureProject: (path: string, activate: boolean) => string;
  openAt: (path: string, line: number, col: number) => void;
  terms: Record<string, ProjectTerms>;
  openTerminal: (pid: string, label?: string) => number | null;
  closeTerminal: (pid: string, id: number) => void;
  setTerminalStatus: (pid: string, id: number, status: TermStatus | undefined) => void;
};

type Request = { id: number; tool: string; args: Record<string, unknown> };

const str = (v: unknown, name: string) => {
  if (typeof v !== "string" || !v.trim()) throw `missing "${name}"`;
  return v.trim();
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useMcp(ctx: McpContext) {
  const ref = useRef(ctx);
  ref.current = ctx;

  useEffect(
    () =>
      listen<Request>("mcp-request", (req) => {
        // 网页版每个开着的页面都收得到:只让正在看的那个做,不然开几个页面就开几个终端
        if (!IS_TAURI && document.visibilityState !== "visible") return;
        run(ref, req.tool, req.args ?? {}).then(
          (result) => void call("mcp_reply", { id: req.id, ok: true, result }),
          (err) => void call("mcp_reply", { id: req.id, ok: false, result: String(err) }),
        );
      }),
    [],
  );
}

function projectOf(ctx: McpContext, path: string): Project | undefined {
  return ctx.projects.find((p) => isUnder(p.path, path));
}

function ownerOf(ctx: McpContext, id: number): string | undefined {
  return Object.entries(ctx.terms).find(([, t]) => t.tabs.some((x) => x.id === id))?.[0];
}

/** ctx 每次现取:等完后端(查路径)回来,项目列表、终端可能已经变了,用调用进来那一刻的会认错、加重 */
async function run(ref: { current: McpContext }, tool: string, a: Record<string, unknown>): Promise<unknown> {
  let ctx = ref.current;
  switch (tool) {
    case "list_projects":
      return ctx.projects.map((p) => ({ name: p.name, path: p.path, shown: p.id === ctx.activeId }));

    case "open_project": {
      const path = str(a.path, "path");
      if (!(await pathIsDir(path))) throw `not a folder: ${path}`;
      ref.current.ensureProject(path, true);
      return `opened ${path}`;
    }

    case "open_file": {
      const path = str(a.path, "path");
      if ((await fileMtime(path)) == null) throw `no such file: ${path}`;
      ctx = ref.current;
      const p = projectOf(ctx, path);
      if (!p) throw `${path} is not inside any open project; call open_project first`;
      ctx.ensureProject(p.path, true);
      ctx.openAt(path, typeof a.line === "number" ? a.line : 1, 0);
      return `showing ${path}`;
    }

    case "list_terminals":
      return Object.entries(ctx.terms).flatMap(([pid, t]) => {
        const project = ctx.projects.find((p) => p.id === pid)?.path;
        return t.tabs.map((tab) => ({
          id: tab.id,
          project,
          title: tab.title || tab.label,
          byYou: mcpOwned.has(tab.id),
          exited: !!tab.exited,
          status: tab.status ?? null,
        }));
      });

    case "new_terminal": {
      const project = str(a.project, "project");
      if (!(await pathIsDir(project))) throw `not a folder: ${project}`;
      ctx = ref.current;
      const pid = ctx.ensureProject(project, false);
      const title = typeof a.title === "string" && a.title.trim() ? a.title.trim() : undefined;
      const id = ctx.openTerminal(pid, title);
      if (id == null) throw "no shell available";
      mcpOwned.add(id);
      if (typeof a.command === "string" && a.command.trim()) setStartupCommand(id, a.command.trim());
      return { id };
    }

    case "read_terminal": {
      const id = Number(a.id);
      const n = Math.min(2000, Math.max(1, typeof a.lines === "number" ? a.lines : 60));
      const text = readScreen(id, n);
      if (text == null) throw `no terminal ${id}`;
      return text || "(empty)";
    }

    case "send_to_terminal": {
      const id = Number(a.id);
      if (!mcpOwned.has(id)) throw `terminal ${id} was not opened by you (new_terminal); you can only read it`;
      const text = typeof a.text === "string" ? a.text.replace(/\r\n/g, "\n") : "";
      if (text) await ptyWrite(id, bracketedPaste(id) && text.length > 1 ? `\x1b[200~${text}\x1b[201~` : text);
      if (a.enter !== false) {
        // 回车单独发、稍等一下:和文字连在一起发,有的程序(Claude Code)会当成粘贴里的换行而不是提交
        await wait(150);
        await ptyWrite(id, "\r");
      }
      return "sent";
    }

    case "set_terminal_status": {
      const id = Number(a.id);
      const pid = ownerOf(ctx, id);
      if (!pid) throw `no terminal ${id}`;
      const state = a.state;
      if (state !== "running" && state !== "done" && state !== "error" && state !== "none") throw `bad state: ${String(state)}`;
      const message = typeof a.message === "string" && a.message.trim() ? a.message.trim() : undefined;
      ctx.setTerminalStatus(pid, id, state === "none" ? undefined : { state, message });
      return "ok";
    }

    case "close_terminal": {
      const id = Number(a.id);
      if (!mcpOwned.has(id)) throw `terminal ${id} was not opened by you`;
      const pid = ownerOf(ctx, id);
      if (!pid) throw `no terminal ${id}`;
      ctx.closeTerminal(pid, id);
      return "closed";
    }

    default:
      throw `unknown tool: ${tool}`;
  }
}
