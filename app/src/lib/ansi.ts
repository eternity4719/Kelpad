// 把带 ANSI 颜色码的一行字拆成带样式的几段(自定义状态栏用)。
// 认:0 重置、1 粗体、2 暗淡、3 斜体、4 下划线、22/23/24 取消、30-37 / 90-97 / 39 前景色、38;5;n 256 色、38;2;r;g;b 真彩色;
// 16 色跟着主题走(用主题的变量),别的码(背景色、光标移动)忽略
import type { CSSProperties } from "react";

export type Segment = { text: string; style: CSSProperties };

/** 16 色:普通 8 个和亮色 8 个用同一组主题颜色 */
const BASE = ["var(--text-faint)", "var(--danger)", "var(--success)", "var(--warning)", "var(--info)", "var(--syn-keyword)", "var(--syn-op)", "var(--text)"];

function color256(n: number): string {
  if (n < 16) return BASE[n % 8];
  if (n < 232) {
    const v = [0, 95, 135, 175, 215, 255];
    const i = n - 16;
    return `rgb(${v[Math.floor(i / 36)]}, ${v[Math.floor(i / 6) % 6]}, ${v[i % 6]})`;
  }
  const g = 8 + (n - 232) * 10;
  return `rgb(${g}, ${g}, ${g})`;
}

export function parseAnsi(line: string): Segment[] {
  const out: Segment[] = [];
  let style: CSSProperties = {};
  // 按 ESC[...m 切开;别的控制序列(ESC[K 之类)直接去掉
  const parts = line.split(/(\x1b\[[0-9;:]*m)/);
  for (const part of parts) {
    const m = /^\x1b\[([0-9;:]*)m$/.exec(part);
    if (!m) {
      const text = part.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "");
      if (text) out.push({ text, style });
      continue;
    }
    const codes = m[1] === "" ? [0] : m[1].split(/[;:]/).map(Number);
    style = { ...style };
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i];
      if (c === 0) style = {};
      else if (c === 1) style.fontWeight = 600;
      else if (c === 2) style.opacity = 0.6;
      else if (c === 3) style.fontStyle = "italic";
      else if (c === 4) style.textDecoration = "underline";
      else if (c === 22) {
        delete style.fontWeight;
        delete style.opacity;
      } else if (c === 23) delete style.fontStyle;
      else if (c === 24) delete style.textDecoration;
      else if (c >= 30 && c <= 37) style.color = BASE[c - 30];
      else if (c >= 90 && c <= 97) style.color = BASE[c - 90];
      else if (c === 39) delete style.color;
      else if (c === 38 && codes[i + 1] === 5) {
        style.color = color256(codes[i + 2] ?? 7);
        i += 2;
      } else if (c === 38 && codes[i + 1] === 2) {
        style.color = `rgb(${codes[i + 2] ?? 0}, ${codes[i + 3] ?? 0}, ${codes[i + 4] ?? 0})`;
        i += 4;
      } else if ((c === 48 || c === 58) && (codes[i + 1] === 5 || codes[i + 1] === 2)) {
        // 背景色、下划线颜色:跳过它的参数
        i += codes[i + 1] === 5 ? 2 : 4;
      }
    }
  }
  return out;
}
