// 桌面版和网页版的分界:界面代码只调这里,不直接碰 @tauri-apps。
// 桌面版:Tauri invoke / 事件 / Channel;网页版:POST /api/call/<命令>,事件和终端走一条 WebSocket。
// 命令表两边是同一份(core/src/commands.rs)。
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const IS_TAURI = "__TAURI_INTERNALS__" in window;

/**
 * 桌面版跑在 macOS 上。快捷键改认 Cmd、不显示资源管理器右键菜单。
 * 网页版不算,在 Mac 的浏览器里也照旧用 Ctrl:Cmd+T / Cmd+W / Cmd+N 是浏览器自己的,网页拦不住
 */
export const IS_MAC_APP = IS_TAURI && /Mac/.test(navigator.userAgent);

/** 这个窗口的编号:桌面版主窗口 main、新开的 w1、w2…;网页版只有 main */
export const WINDOW_LABEL = IS_TAURI ? getCurrentWindow().label : "main";

/** 终端编号按窗口分段(main 从 1 起,w1 从 100001 起…),几个窗口开的终端编号不撞;搬到别的窗口时编号不变 */
export const TERMINAL_ID_BASE = (Number(WINDOW_LABEL.replace(/^w/, "")) || 0) * 100000;

/** 快捷键的主修饰键按下没有:Mac 桌面版看 Cmd,别的看 Ctrl */
export const modKey = (e: { ctrlKey: boolean; metaKey: boolean }) => (IS_MAC_APP ? e.metaKey : e.ctrlKey);

/** 界面上写的快捷键:Mac 桌面版把「Ctrl+」换成「Cmd+」 */
export const keyLabel = (s: string) => (IS_MAC_APP ? s.replace(/Ctrl\+/g, "Cmd+") : s);

/** 后端那台机器的路径分隔符:桌面版 Windows 是 `\`、macOS 是 `/`,网页版看服务器(Docker 里是 `/`) */
export let SEP = IS_TAURI && !IS_MAC_APP ? "\\" : "/";
/** 网页版打开项目时文件夹选择框从哪开始 */
export let WORKSPACE = "";

/** 网页版 HTML 预览的端口(和界面不同源) */
export let PREVIEW_PORT = 0;

export type Session = { loggedIn: boolean; workspace: string; sep: string; version: string; previewPort?: number };

/** 启动时先调:网页版问服务器登录没有、分隔符是什么。桌面版直接算登录了 */
export async function initSession(): Promise<Session> {
  if (IS_TAURI) return { loggedIn: true, workspace: "", sep: SEP, version: "" };
  const s = (await (await fetch("/api/session")).json()) as Session;
  SEP = s.sep;
  WORKSPACE = s.workspace;
  PREVIEW_PORT = s.previewPort ?? 0;
  return s;
}

export async function login(password: string): Promise<boolean> {
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  return res.ok;
}

export async function logout() {
  await fetch("/api/logout", { method: "POST" });
  location.reload();
}

/** 调后端命令(core/src/commands.rs 里的那张表) */
export async function call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (IS_TAURI) return invoke<T>("call", { cmd, args });
  const res = await fetch(`/api/call/${cmd}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (res.status === 401) {
    location.reload();
    throw new Error("not logged in");
  }
  const body = await res.json();
  if (!res.ok) throw typeof body === "string" ? body : JSON.stringify(body);
  return body as T;
}

/** 只有桌面版才有的命令(资源管理器、右键菜单、记事本……),网页版界面上不显示这些入口 */
export function desktop<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!IS_TAURI) return Promise.reject(new Error(`${cmd} is desktop only`));
  return invoke<T>(cmd, args);
}

// ---------- 网页版的 WebSocket ----------

type WsMsg =
  | { type: "event"; name: string; payload: unknown }
  | { type: "pty"; id: number; event: unknown }
  | { type: "error"; id: number; message: string };

const eventHandlers = new Map<string, Set<(payload: unknown) => void>>();
/** 终端 id → 收它输出的回调,以及它开在哪条连接上(终端归连接,连接断了只结束它自己的) */
const ptyHandlers = new Map<number, { handler: (e: unknown) => void; socket: WebSocket }>();
let socket: WebSocket | null = null;
let queue: string[] = [];

function ws(): WebSocket {
  if (socket && socket.readyState <= WebSocket.OPEN) return socket;
  const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
  s.onopen = () => {
    for (const m of queue) s.send(m);
    queue = [];
  };
  s.onmessage = (ev) => {
    const msg = JSON.parse(ev.data as string) as WsMsg;
    if (msg.type === "event") eventHandlers.get(msg.name)?.forEach((h) => h(msg.payload));
    if (msg.type === "pty") ptyHandlers.get(msg.id)?.handler(msg.event);
    if (msg.type === "error") {
      const bytes = new TextEncoder().encode(`\r\n${msg.message}\r\n`);
      ptyHandlers.get(msg.id)?.handler({ kind: "data", b64: btoa(String.fromCharCode(...bytes)) });
    }
  };
  // 断了(服务器重启、网络抖)这条连接上的终端已经被结束了,告诉它们「退出了」;事件下次用到时重连。
  // 只管自己的:旧连接的关闭晚到时,可能已经换上新连接、新连接上也开了终端
  s.onclose = () => {
    for (const [id, p] of ptyHandlers) {
      if (p.socket !== s) continue;
      ptyHandlers.delete(id);
      p.handler({ kind: "exit", code: -1 });
    }
    if (socket !== s) return;
    socket = null;
    if (eventHandlers.size > 0) setTimeout(ws, 2000);
  };
  socket = s;
  return s;
}

function wsSend(msg: object) {
  const s = ws();
  const text = JSON.stringify(msg);
  if (s.readyState === WebSocket.OPEN) s.send(text);
  else queue.push(text);
}

/** 订阅后端推来的事件(AI 经 MCP 的调用;桌面版还有「打开文件夹」)。返回取消订阅 */
export function listen<T>(name: string, handler: (payload: T) => void): () => void {
  if (IS_TAURI) {
    // 只收发给这个窗口的(和发给所有窗口的)。不带 target 的默认是「任意目标」,后端发给别的窗口的也会收到:
    // MCP 调用会被几个窗口同时执行、谁先回算谁的
    const un = tauriListen<T>(name, ({ payload }) => handler(payload), { target: WINDOW_LABEL });
    return () => void un.then((f) => f());
  }
  const set = eventHandlers.get(name) ?? new Set();
  set.add(handler as (p: unknown) => void);
  eventHandlers.set(name, set);
  ws();
  return () => set.delete(handler as (p: unknown) => void);
}

// ---------- 终端 ----------

export type PtyEvent = { kind: "data"; b64: string } | { kind: "exit"; code: number };

export async function ptySpawn(
  id: number,
  shell: string,
  cwd: string,
  cols: number,
  rows: number,
  onEvent: (e: PtyEvent) => void,
) {
  if (IS_TAURI) {
    const channel = new Channel<PtyEvent>();
    channel.onmessage = onEvent;
    return invoke<void>("pty_spawn", { id, shell, cwd, cols, rows, onEvent: channel });
  }
  const handler = (e: unknown) => {
    const ev = e as PtyEvent;
    if (ev.kind === "exit") ptyHandlers.delete(id);
    onEvent(ev);
  };
  ptyHandlers.set(id, { handler, socket: ws() });
  wsSend({ op: "spawn", id, shell, cwd, cols, rows });
}

export async function ptyWrite(id: number, data: string) {
  if (IS_TAURI) return invoke<void>("pty_write", { id, data });
  wsSend({ op: "write", id, data });
}

export async function ptyResize(id: number, cols: number, rows: number) {
  if (IS_TAURI) return invoke<void>("pty_resize", { id, cols, rows });
  wsSend({ op: "resize", id, cols, rows });
}

/** 终端要搬到别的窗口:挂起,输出先攒在后端(只有桌面版能开多个窗口) */
export async function ptyDetach(id: number) {
  if (IS_TAURI) return invoke<void>("pty_detach", { id });
}

/** 接上搬过来的终端:先收到挂起期间攒的输出,之后照常。终端已经没了返回 false */
export async function ptyAttach(id: number, onEvent: (e: PtyEvent) => void): Promise<boolean> {
  if (!IS_TAURI) return false;
  const channel = new Channel<PtyEvent>();
  channel.onmessage = onEvent;
  return invoke<boolean>("pty_attach", { id, onEvent: channel });
}

export async function ptyKill(id: number) {
  if (IS_TAURI) return invoke<void>("pty_kill", { id });
  wsSend({ op: "kill", id });
}

// ---------- 其他 ----------

/** 本地文件的网址(图片预览、Markdown 里的图片) */
export function fileUrl(path: string): string {
  if (IS_TAURI) return convertFileSrc(path);
  return `/api/file?path=${encodeURIComponent(path)}`;
}

/** 在浏览器里打开网页地址 */
export function openExternal(url: string) {
  if (IS_TAURI) return invoke<void>("open_url", { url });
  window.open(url, "_blank", "noopener");
  return Promise.resolve();
}

/** 桌面版窗口启动时是藏着的(tauri.conf.json 的 visible: false),界面按主题画出第一帧再显示,浅色主题就不会先闪一下深色 */
export function showWindowWhenPainted() {
  if (!IS_TAURI) return;
  // 两帧之后:第一帧排版,第二帧已经画上屏
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const w = getCurrentWindow();
      void w.show().then(() => w.setFocus());
    }),
  );
}

/**
 * 关窗口、关网页前最后存一次(界面状态攒半秒才写,刚改完就关会丢)。
 * 桌面版拦下关窗口,存完再关;网页版在 pagehide 里用 keepalive 发,页面没了请求也照样发完
 */
export function onExit(save: () => { cmd: string; args: Record<string, unknown> } | null) {
  if (IS_TAURI) {
    void getCurrentWindow().onCloseRequested(async () => {
      const req = save();
      // 存失败也照常关,别把窗口卡住
      if (req) await invoke("call", req).catch(() => {});
    });
    return;
  }
  window.addEventListener("pagehide", () => {
    const req = save();
    if (!req) return;
    void fetch(`/api/call/${req.cmd}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.args),
      keepalive: true,
    }).catch(() => {});
  });
}

export function setWindowTitle(title: string) {
  if (IS_TAURI) {
    void getCurrentWindow().setTitle(title);
    return;
  }
  document.title = title;
}
