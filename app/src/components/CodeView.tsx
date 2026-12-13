// 只读看代码:CodeMirror 6,带行号、折叠、Ctrl+F 搜索、语言服务报错的波浪线。
// 文件被外面改了(cc 写代码、git 切分支)会自动重读,滚动位置不丢,并同步给语言服务
import { useEffect, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap } from "@codemirror/view";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { fileMtime, formatSize, readFile, type FileContent } from "../lib/api";
import { editorTheme } from "../lib/editorTheme";
import { languageFor } from "../lib/languages";
import {
  firstLocation,
  hoverMarkdown,
  lspChange,
  lspClose,
  lspOpen,
  lspRequest,
  severityName,
  type LspDiagnostic,
} from "../lib/lsp";
import { cmPhrases, phraseSlot, relocalize } from "../lib/phrases";
import { APPEARANCE_EVENT } from "../lib/appearance";
import { LANG_EVENT, t } from "../lib/i18n";
import { MarkdownView } from "./MarkdownView";
import { HtmlView, isHtml } from "./HtmlView";

export type FileInfo = { language: string; encoding: string; lines: number };
export type Jump = { line: number; col: number; nonce: number };

type Props = {
  root: string;
  path: string;
  name: string;
  visible: boolean;
  diagnostics: LspDiagnostic[] | undefined;
  jump: Jump | undefined;
  /** 语言服务重启时加一,重新把文件交给它 */
  lspEpoch: number;
  /** Markdown 文件显示渲染后的预览(编辑器留着,只是藏起来) */
  preview: boolean;
  onOpenFile: (path: string) => void;
  /** 跳转定义:打开文件跳到那一行 */
  onOpenAt: (path: string, line: number, col: number) => void;
  onInfo: (info: FileInfo) => void;
};

/** 编辑器里的位置 → LSP 的行列(从 0 开始,列按 UTF-16,JS 字符串本来就是) */
const lspPos = (view: EditorView, pos: number) => {
  const line = view.state.doc.lineAt(pos);
  return { line: line.number - 1, character: pos - line.from };
};

const POLL_MS = 1500;

/** LSP 的行列(UTF-16)→ 文档偏移;JS 字符串本来就是 UTF-16,直接加 */
function toCm(view: EditorView, list: LspDiagnostic[]): Diagnostic[] {
  const doc = view.state.doc;
  const pos = (line: number, ch: number) => {
    if (line >= doc.lines) return doc.length;
    const l = doc.line(line + 1);
    return Math.min(l.from + ch, l.to);
  };
  return list.map((d) => {
    const from = pos(d.range.start.line, d.range.start.character);
    let to = pos(d.range.end.line, d.range.end.character);
    // 零宽的标一个字,不然看不见
    if (to <= from) to = Math.min(from + 1, doc.lineAt(from).to);
    return {
      from,
      to: Math.max(to, from),
      severity: severityName(d.severity),
      message: d.message,
      source: d.source,
    };
  });
}

export function CodeView({ root, path, name, visible, diagnostics, jump, lspEpoch, preview, onOpenFile, onOpenAt, onInfo }: Props) {
  /** 这个文件有没有语言服务在管(没有就不发跳转、悬停请求) */
  const lspOn = useRef(false);
  const goto = useRef(onOpenAt);
  goto.current = onOpenAt;
  /** 跳转定义时状态栏旁边显示一句提示(在库里、没找到) */
  const [notice, setNotice] = useState<string | null>(null);

  const gotoDefinition = async (view: EditorView, pos: number) => {
    if (!lspOn.current) return;
    const { line, character } = lspPos(view, pos);
    try {
      const loc = firstLocation(await lspRequest(root, path, "textDocument/definition", line, character));
      if (!loc) return flash(t("没找到定义"));
      if ("uri" in loc) return flash(t("定义在库里,没法打开:{uri}", { uri: loc.uri }));
      goto.current(loc.path, loc.line, loc.col);
    } catch (e) {
      flash(String(e));
    }
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((m) => (m === msg ? null : m)), 3500);
  };

  // 悬停:问语言服务这个位置是什么,把它给的说明(Markdown)显示成提示框
  const hover = hoverTooltip(async (view, pos) => {
    if (!lspOn.current) return null;
    const { line, character } = lspPos(view, pos);
    let md = "";
    try {
      md = hoverMarkdown(await lspRequest(root, path, "textDocument/hover", line, character));
    } catch {
      return null;
    }
    if (!md) return null;
    return {
      pos,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "lsp-hover markdown-body";
        dom.innerHTML = DOMPurify.sanitize(marked.parse(md, { async: false }));
        return { dom };
      },
    };
  }, { hoverTime: 400 });
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const mtime = useRef(0);
  const text = useRef<string | null>(null);
  const pendingJump = useRef<Jump | undefined>(undefined);
  const phrases = useRef(phraseSlot());
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lang = languageFor(name);
  const info = useRef<FileInfo | null>(null);

  const applyJump = (j: Jump) => {
    const v = view.current;
    if (!v) {
      pendingJump.current = j;
      return;
    }
    const doc = v.state.doc;
    const line = doc.line(Math.min(Math.max(j.line, 1), doc.lines));
    const at = Math.min(line.from + j.col, line.to);
    v.dispatch({
      selection: EditorSelection.cursor(at),
      effects: EditorView.scrollIntoView(at, { y: "center" }),
    });
    v.focus();
  };

  // 读文件;已经有编辑器就只换内容
  const load = async () => {
    try {
      const c = await readFile(path);
      setError(null);
      setContent(c);
      if (c.kind !== "text") return;
      const first = text.current === null;
      const changed = !first && text.current !== c.text;
      mtime.current = c.mtime;
      text.current = c.text;
      info.current = { language: lang?.name ?? t("纯文本"), encoding: c.encoding, lines: c.text.split("\n").length };
      if (first) void lspOpen(root, path, c.text).then((ok) => (lspOn.current = ok));
      if (changed) void lspChange(root, path, c.text);
      const v = view.current;
      // 只是修改时间变了、内容一样(git 切回来、保存没改)就不动编辑器
      if (v && v.state.doc.toString() !== c.text) {
        const scroll = v.scrollDOM.scrollTop;
        const sel = v.state.selection.main;
        const len = c.text.length;
        // 光标留在原处(超出新长度就放末尾),不然整篇替换会把光标挪到最后
        v.dispatch({
          changes: { from: 0, to: v.state.doc.length, insert: c.text },
          selection: { anchor: Math.min(sel.anchor, len), head: Math.min(sel.head, len) },
        });
        v.scrollDOM.scrollTop = scroll;
      }
    } catch (e) {
      setError(String(e));
    }
  };

  useEffect(() => {
    void load();
    return () => void lspClose(root, path);
  }, [path]);

  // 语言服务重启了:把当前内容重新交给它
  useEffect(() => {
    if (lspEpoch > 0 && text.current !== null) void lspOpen(root, path, text.current).then((ok) => (lspOn.current = ok));
  }, [lspEpoch]);

  // 第一次读到文本时建编辑器
  useEffect(() => {
    if (content?.kind !== "text" || view.current || !host.current) return;
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: content.text,
        extensions: [
          basicSetup,
          EditorState.readOnly.of(true),
          phrases.current.of(cmPhrases()),
          editorTheme,
          lintGutter(),
          hover,
          // Ctrl+点击、F12:跳到定义
          EditorView.domEventHandlers({
            mousedown: (e, view) => {
              if (!e.ctrlKey || e.button !== 0) return false;
              const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
              if (pos == null) return false;
              e.preventDefault();
              void gotoDefinition(view, pos);
              return true;
            },
          }),
          keymap.of([{ key: "F12", run: (view) => (void gotoDefinition(view, view.state.selection.main.head), true) }]),
          lang ? lang.load() : [],
        ],
      }),
    });
    if (pendingJump.current) {
      const j = pendingJump.current;
      pendingJump.current = undefined;
      requestAnimationFrame(() => applyJump(j));
    }
  }, [content]);

  useEffect(() => {
    // 设置里改了代码字体字号:重新量行高
    const remeasure = () => view.current?.requestMeasure();
    // 切了界面语言:搜索面板这些 CodeMirror 自带的文字跟着换
    const onLang = () => view.current && relocalize(view.current, phrases.current);
    window.addEventListener(APPEARANCE_EVENT, remeasure);
    window.addEventListener(LANG_EVENT, onLang);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, remeasure);
      window.removeEventListener(LANG_EVENT, onLang);
      view.current?.destroy();
    };
  }, []);

  // 报错波浪线:内容一换就按新内容重新摆一遍
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch(setDiagnostics(v.state, toCm(v, diagnostics ?? [])));
  }, [diagnostics, content]);

  useEffect(() => {
    if (jump) applyJump(jump);
  }, [jump?.nonce]);

  // 显示出来时:重新量尺寸、报状态栏信息;显示期间隔一会儿看看文件变没变
  useEffect(() => {
    if (!visible) return;
    view.current?.requestMeasure();
    // 代码窗一弹出就能 Ctrl+F、方向键翻,不用先点一下
    view.current?.focus();
    if (info.current) onInfo(info.current);
    const check = async () => {
      // 第一次还没读完时不查,免得同一个文件读两遍
      if (!document.hasFocus() || mtime.current === 0) return;
      const m = await fileMtime(path);
      if (m !== null && m !== mtime.current) await load().then(() => info.current && onInfo(info.current));
    };
    void check();
    const timer = window.setInterval(check, POLL_MS);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [visible, path, content]);

  return (
    <div className="code-view" style={{ display: visible ? "flex" : "none" }}>
      {error && <div className="placeholder">{error}</div>}
      {content?.kind === "binary" && <div className="placeholder">{t("二进制文件({size}),不预览", { size: formatSize(content.size) })}</div>}
      {content?.kind === "tooLarge" && <div className="placeholder">{t("文件太大({size}),不打开", { size: formatSize(content.size) })}</div>}
      {preview && content?.kind === "text" && isHtml(path) && <HtmlView root={root} path={path} text={content.text} />}
      {preview && content?.kind === "text" && !isHtml(path) && <MarkdownView path={path} text={content.text} onOpenFile={onOpenFile} />}
      {notice && visible && <div className="code-notice">{notice}</div>}
      <div ref={host} className="cm-host" style={{ display: content?.kind === "text" && !preview ? "block" : "none" }} />
    </div>
  );
}
