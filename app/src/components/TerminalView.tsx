// 一个终端标签页:xterm.js 画界面,后端伪终端跑真的 PowerShell/cmd/bash。
// 切项目、切标签只是藏起来,进程一直在跑;关标签页才结束进程
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CaseSensitive, X } from "lucide-react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { UnicodeGraphemesAddon } from "@xterm/addon-unicode-graphemes";
import { WebglAddon } from "@xterm/addon-webgl";
import { SerializeAddon } from "@xterm/addon-serialize";
import "@xterm/xterm/css/xterm.css";
import { decodeBase64, ptyAttach, ptyKill, ptyResize, ptySpawn, ptyWrite, type PtyEvent } from "../lib/api";
import { IS_MAC_APP, modKey, openExternal } from "../lib/ipc";
import { APPEARANCE_EVENT, terminalFont } from "../lib/appearance";
import { getTheme, terminalSearchColors, terminalTheme, THEME_EVENT } from "../lib/themes";
import { mcpOwned, registerTerminal, runStartupCommand, unregisterTerminal, type MovedTerminal } from "../lib/termRegistry";
// 这个文件里 t 是终端对象,翻译函数换个名字
import { t as tr } from "../lib/i18n";

/** 显示在哪:整块、分屏左半、分屏右半,null = 藏起来 */
export type Slot = "full" | "left" | "right" | null;

type Props = {
  id: number;
  shell: string;
  cwd: string;
  slot: Slot;
  /** 从别的窗口搬过来的:不开新 shell,画上原来的屏幕再接上还在跑的进程 */
  moved?: MovedTerminal;
  onExit: (code: number) => void;
  onTitle: (title: string) => void;
  onFocus: () => void;
};

export function TerminalView({ id, shell, cwd, slot, moved, onExit, onTitle, onFocus }: Props) {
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
      fontWeight: font.weight,
      fontWeightBold: font.boldWeight,
      // WebGL 渲染先把字画进一张画布:不透明的画布浏览器用 ClearType 彩色抗锯齿(字边带红蓝,看着锐、亮),
      // 透明的只能用灰度抗锯齿(和 JetBrains IDE 一样柔)。底色照样是主题的实色,开了也不会透出后面的东西
      allowTransparency: font.grayscale,
      lineHeight: 1.15,
      cursorBlink: true,
      scrollback: 20000,
      allowProposedApi: true,
      // 程序输出的超链接(OSC 8,文字和网址分开的那种):同样用系统浏览器开,不弹 xterm 默认的确认框
      linkHandler: { activate: (_e, uri) => void openExternal(uri), allowNonHttpProtocols: false },
      theme: terminalTheme(getTheme()),
    });
    const f = new FitAddon();
    t.loadAddon(f);
    // 点终端里的网址:用系统浏览器开(xterm 默认走 window.open,桌面版的 WebView 里不一定开得到浏览器)
    t.loadAddon(new WebLinksAddon((_e, uri) => void openExternal(uri)));
    // 字符宽度按 Unicode 15 算(xterm 默认是 Unicode 6),emoji 组合(❤️ 这类带变体符的、👍🏽 肤色、👨‍👩‍👧 ZWJ、国旗)当一个字:
    // 和程序、新版 ConPTY 算的对上,不然光标错位、字叠在一起。加载时自己切到 "15-graphemes"
    t.loadAddon(new UnicodeGraphemesAddon());
    const s = new SearchAddon();
    t.loadAddon(s);
    search.current = s;
    // 搬到别的窗口时把屏幕(含回滚区)取下来带过去
    const serializer = new SerializeAddon();
    t.loadAddon(serializer);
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
    // 后端推来的输出和退出
    const onPty = (e: PtyEvent) => {
      if (e.kind === "data") {
        t.write(decodeBase64(e.b64));
        return;
      }
      t.write(`\r\n\x1b[90m${tr("[进程已退出,代码 {code}]", { code: e.code })}\x1b[0m\r\n`);
      callbacks.current.onExit(e.code);
    };
    registerTerminal(id, t, serializer, () => void ptyAttach(id, onPty));
    // 搬过来的 AI 开的终端,AI 照样能往里输入、能关
    if (moved?.byAi) mcpOwned.add(id);
    fit.current = f;
    // 藏着开的(AI 经 MCP 在别的项目里开的)量不出尺寸,硬量会量成十来列宽,里面跑的程序(cc)全挤成一条;
    // 先给个常见大小,切过去显示时再按实际大小量(见下面 slot 那段)
    if (host.current!.offsetParent === null) t.resize(120, 40);
    else f.fit();

    const copySelection = () => {
      void navigator.clipboard.writeText(t.getSelection());
      t.clearSelection();
    };

    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const key = e.key.toLowerCase();
      // Ctrl+F(Mac 桌面版 Cmd+F)在终端输出里找字(和 VS Code 的终端一样,不发给程序)
      if (modKey(e) && !e.shiftKey && !e.altKey && e.code === "KeyF") {
        // 拦住浏览器自己的页内查找(网页版;桌面版已经在窗口配置里关了 WebView2 的快捷键),不然弹出两个搜索框
        e.preventDefault();
        setFinding(true);
        requestAnimationFrame(() => findInput.current?.select());
        return false;
      }
      // Mac 桌面版:Cmd+C / Cmd+V 走系统「编辑」菜单的复制粘贴(xterm 自己接复制粘贴事件),Ctrl+C / Ctrl+V 原样发给程序
      // 有选中文字时 Ctrl+C 是复制,没选中照常发中断
      if (!IS_MAC_APP && e.ctrlKey && !e.altKey && key === "c" && t.hasSelection()) {
        copySelection();
        return false;
      }
      // Ctrl+V / Ctrl+Shift+V 交给浏览器的粘贴事件,xterm 会按括号粘贴模式发给程序
      if (!IS_MAC_APP && e.ctrlKey && !e.altKey && key === "v") return false;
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

    // 从别的窗口搬过来的(只在挂上时看一次):按原来的行列画上原来的屏幕,再接上后端还在跑的进程,
    // 挂起期间攒的输出接着画;然后按这边的大小重排。不是搬来的就开一个新 shell
    const start = moved
      ? new Promise<void>((r) => {
          t.resize(moved.cols, moved.rows);
          t.write(moved.data, r);
        })
          .then(() => ptyAttach(id, onPty))
          .then((alive) => {
            if (!alive) onPty({ kind: "exit", code: -1 });
            if (host.current?.offsetParent == null) return;
            f.fit();
            void ptyResize(id, t.cols, t.rows);
          })
      : ptySpawn(id, shell, cwd, t.cols, t.rows, onPty)
          // 经 MCP 开的、带了命令的(比如 claude):shell 起来就执行
          .then(() => runStartupCommand(id));
    start.catch((err) => t.write(`\x1b[31m${String(err)}\x1b[0m\r\n`));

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

    // 设置里改了终端字体、字号、粗细:换上、重排行列
    const onAppearance = () => {
      const next = terminalFont();
      t.options.fontFamily = next.family;
      t.options.fontSize = next.size;
      t.options.fontWeight = next.weight;
      t.options.fontWeightBold = next.boldWeight;
      t.options.allowTransparency = next.grayscale;
      if (!host.current || host.current.offsetParent === null) return;
      f.fit();
      void ptyResize(id, t.cols, t.rows);
    };
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    // 换了主题:终端跟着换色(xterm 读不了 CSS 变量,要给色值)
    const onTheme = () => {
      t.options.theme = terminalTheme(getTheme());
    };
    window.addEventListener(THEME_EVENT, onTheme);

    return () => {
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
      window.removeEventListener(THEME_EVENT, onTheme);
      observer.disconnect();
      resultsSub.dispose();
      dataSub.dispose();
      titleSub.dispose();
      // 搬到别的窗口的进程还要接着跑,只有真关掉才结束
      if (!unregisterTerminal(id)) void ptyKill(id);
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
    const opts = { caseSensitive, decorations: terminalSearchColors(getTheme()), incremental: next };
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
