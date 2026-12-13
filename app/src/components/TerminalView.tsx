// 一个终端标签页:xterm.js 画界面,后端伪终端跑真的 PowerShell/cmd/bash。
// 切项目、切标签只是藏起来,进程一直在跑;关标签页才结束进程
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CaseSensitive, X } from "lucide-react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import "@xterm/xterm/css/xterm.css";
import { decodeBase64, ptyKill, ptyResize, ptySpawn, ptyWrite } from "../lib/api";
import { APPEARANCE_EVENT, terminalFont } from "../lib/appearance";
// 这个文件里 t 是终端对象,翻译函数换个名字
import { t as tr } from "../lib/i18n";

/** 显示在哪:整块、分屏左半、分屏右半,null = 藏起来 */
export type Slot = "full" | "left" | "right" | null;

type Props = {
  id: number;
  shell: string;
  cwd: string;
  slot: Slot;
  onExit: (code: number) => void;
  onTitle: (title: string) => void;
  onFocus: () => void;
};

const THEME = {
  background: "#16181d",
  foreground: "#d4d8e0",
  cursor: "#5eead4",
  cursorAccent: "#16181d",
  selectionBackground: "#2b4a45",
  black: "#1d2026",
  red: "#f07178",
  green: "#a5d6a7",
  yellow: "#ffcb6b",
  blue: "#7cc7ff",
  magenta: "#c792ea",
  cyan: "#5eead4",
  white: "#d4d8e0",
  brightBlack: "#6b7382",
  brightRed: "#ff8a95",
  brightGreen: "#c3e88d",
  brightYellow: "#ffe08a",
  brightBlue: "#9ad5ff",
  brightMagenta: "#ddb0ff",
  brightCyan: "#99f6e4",
  brightWhite: "#ffffff",
};

/** 终端搜索的高亮:所有命中淡黄,当前那个亮黄 */
const FIND_DECORATIONS = {
  matchBackground: "#4a3f1c",
  matchBorder: "#8a7330",
  matchOverviewRuler: "#8a7330",
  activeMatchBackground: "#b8912e",
  activeMatchBorder: "#ffcb6b",
  activeMatchColorOverviewRuler: "#ffcb6b",
};

export function TerminalView({ id, shell, cwd, slot, onExit, onTitle, onFocus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const prevSlot = useRef<Slot>(null);
  const search = useRef<SearchAddon | null>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [cased, setCased] = useState(false);
  const [hits, setHits] = useState<{ index: number; count: number } | null>(null);
  // 回调每次渲染都是新的,放进 ref 免得终端跟着重建
  const callbacks = useRef({ onExit, onTitle, onFocus });
  callbacks.current = { onExit, onTitle, onFocus };

  useEffect(() => {
    const font = terminalFont();
    const t = new Terminal({
      // WebGL 渲染读不了 CSS 变量,字体字号直接给(来自设置)
      fontFamily: font.family,
      fontSize: font.size,
      lineHeight: 1.15,
      cursorBlink: true,
      scrollback: 20000,
      allowProposedApi: true,
      theme: THEME,
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.loadAddon(new WebLinksAddon());
    const s = new SearchAddon();
    t.loadAddon(s);
    search.current = s;
    const resultsSub = s.onDidChangeResults(({ resultIndex, resultCount }) => setHits({ index: resultIndex, count: resultCount }));
    t.open(host.current!);
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => webgl.dispose());
      t.loadAddon(webgl);
    } catch {
      // 显卡不支持就用默认的 DOM 渲染
    }
    term.current = t;
    fit.current = f;
    f.fit();

    const copySelection = () => {
      void navigator.clipboard.writeText(t.getSelection());
      t.clearSelection();
    };

    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const key = e.key.toLowerCase();
      // Ctrl+F 在终端输出里找字(和 VS Code 的终端一样,不发给程序)
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyF") {
        setFinding(true);
        requestAnimationFrame(() => findInput.current?.select());
        return false;
      }
      // 有选中文字时 Ctrl+C 是复制,没选中照常发中断
      if (e.ctrlKey && !e.altKey && key === "c" && t.hasSelection()) {
        copySelection();
        return false;
      }
      // Ctrl+V / Ctrl+Shift+V 交给浏览器的粘贴事件,xterm 会按括号粘贴模式发给程序
      if (e.ctrlKey && !e.altKey && key === "v") return false;
      // Shift+Enter 发换行符(= Ctrl+J):在 Claude Code 里是换行不发送,在 shell 里和回车一样
      if (e.shiftKey && !e.ctrlKey && !e.altKey && e.key === "Enter") {
        void ptyWrite(id, "\n");
        return false;
      }
      return true;
    });

    // 右键:有选中就复制,没有就粘贴(和 Windows Terminal 一样)
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (t.hasSelection()) {
        copySelection();
        return;
      }
      void navigator.clipboard.readText().then((text) => text && t.paste(text));
    };
    host.current!.addEventListener("contextmenu", onContextMenu);
    // 分屏时记住最后点的是哪一边,标签栏跟着高亮
    const onFocusIn = () => callbacks.current.onFocus();
    host.current!.addEventListener("focusin", onFocusIn);

    const dataSub = t.onData((d) => void ptyWrite(id, d));
    const titleSub = t.onTitleChange((title) => callbacks.current.onTitle(title));

    void ptySpawn(id, shell, cwd, t.cols, t.rows, (e) => {
      if (e.kind === "data") {
        t.write(decodeBase64(e.b64));
        return;
      }
      t.write(`\r\n\x1b[90m${tr("[进程已退出,代码 {code}]", { code: e.code })}\x1b[0m\r\n`);
      callbacks.current.onExit(e.code);
    }).catch((err) => t.write(`\x1b[31m${String(err)}\x1b[0m\r\n`));

    // 容器尺寸变了(拖分隔条、改窗口大小)就重排行列并告诉伪终端
    let pending = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(pending);
      pending = window.requestAnimationFrame(() => {
        if (!host.current || host.current.offsetParent === null) return;
        f.fit();
        void ptyResize(id, t.cols, t.rows);
      });
    });
    observer.observe(host.current!);

    // 设置里改了终端字体字号:换上、重排行列
    const onAppearance = () => {
      const next = terminalFont();
      t.options.fontFamily = next.family;
      t.options.fontSize = next.size;
      if (!host.current || host.current.offsetParent === null) return;
      f.fit();
      void ptyResize(id, t.cols, t.rows);
    };
    window.addEventListener(APPEARANCE_EVENT, onAppearance);

    return () => {
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
      observer.disconnect();
      resultsSub.dispose();
      dataSub.dispose();
      titleSub.dispose();
      void ptyKill(id);
      t.dispose();
    };
  }, [id, shell, cwd]);

  useEffect(() => {
    const wasHidden = prevSlot.current === null;
    prevSlot.current = slot;
    const t = term.current;
    if (!slot || !t) return;
    // 刚显示出来或者换了位置,等布局算好再量;从藏着变成显示的顺便拿焦点
    requestAnimationFrame(() => {
      fit.current?.fit();
      void ptyResize(id, t.cols, t.rows);
      if (wasHidden) t.focus();
    });
  }, [slot, id]);

  const find = (next: boolean, q = query, caseSensitive = cased) => {
    const s = search.current;
    if (!s) return;
    if (!q) {
      s.clearDecorations();
      setHits(null);
      return;
    }
    const opts = { caseSensitive, decorations: FIND_DECORATIONS, incremental: next };
    if (next) s.findNext(q, opts);
    else s.findPrevious(q, opts);
  };

  const closeFind = () => {
    setFinding(false);
    search.current?.clearDecorations();
    setHits(null);
    term.current?.focus();
  };

  return (
    <div className={`terminal-host slot-${slot ?? "hidden"}`}>
      <div ref={host} className="terminal-xterm" />
      {finding && (
        <div className="term-find">
          <input
            ref={findInput}
            autoFocus
            placeholder={tr("在终端输出里找")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              find(true, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") find(!e.shiftKey);
              if (e.key === "Escape") {
                e.preventDefault();
                closeFind();
              }
            }}
          />
          <span className="term-find-count">{hits && query ? (hits.count ? `${hits.index + 1}/${hits.count}` : tr("没找到")) : ""}</span>
          <button
            className={`icon-btn${cased ? " on" : ""}`}
            title={tr("区分大小写")}
            onClick={() => {
              setCased(!cased);
              find(true, query, !cased);
            }}
          >
            <CaseSensitive size={14} />
          </button>
          <button className="icon-btn" title={tr("上一个 (Shift+Enter)")} onClick={() => find(false)}>
            <ArrowUp size={14} />
          </button>
          <button className="icon-btn" title={tr("下一个 (Enter)")} onClick={() => find(true)}>
            <ArrowDown size={14} />
          </button>
          <button className="icon-btn" title={tr("关闭 (Esc)")} onClick={closeFind}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
