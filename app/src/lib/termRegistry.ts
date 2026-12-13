// 终端登记表:每个终端标签的 xterm 对象(读屏幕用)、哪些是 AI 经 MCP 开的、开好后要先执行的命令。
// 读屏幕读的是 xterm 已经画好的内容,全屏程序(Claude Code、vim)也和用户看到的一样,不是一堆控制码
import type { Terminal } from "@xterm/xterm";
import { ptyWrite } from "./ipc";

const terminals = new Map<number, Terminal>();
/** 经 MCP 开的标签:只有这些 AI 能往里输入、能关 */
export const mcpOwned = new Set<number>();
/** 开好后要执行的命令(shell 起来之前先存着) */
const startup = new Map<number, string>();

export function registerTerminal(id: number, t: Terminal) {
  terminals.set(id, t);
}

export function unregisterTerminal(id: number) {
  terminals.delete(id);
  mcpOwned.delete(id);
  startup.delete(id);
}

export function setStartupCommand(id: number, command: string) {
  startup.set(id, command);
}

/** 终端进程起来了:有要先执行的命令就发过去 */
export function runStartupCommand(id: number) {
  const cmd = startup.get(id);
  if (!cmd) return;
  startup.delete(id);
  void ptyWrite(id, `${cmd}\r`);
}

/** 程序开了括号粘贴模式(Claude Code、新版 shell 都开):整段文字按「粘贴」发,多行、长文本不会被当成一个个按键 */
export function bracketedPaste(id: number): boolean {
  return terminals.get(id)?.modes.bracketedPasteMode ?? false;
}

/** 屏幕和回滚区最底下 n 行的纯文本,末尾的空行去掉 */
export function readScreen(id: number, n: number): string | null {
  const t = terminals.get(id);
  if (!t) return null;
  const buf = t.buffer.active;
  const end = buf.baseY + t.rows;
  const lines: string[] = [];
  for (let i = Math.max(0, end - n); i < end; i++) lines.push(buf.getLine(i)?.translateToString(true) ?? "");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join("\n");
}
