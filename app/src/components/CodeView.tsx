// 只读看代码:CodeMirror 6,带行号、折叠、Ctrl+F 搜索。
// 文件被外面改了(cc 写代码、git 切分支)会自动重读,滚动位置不丢
import { useEffect, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { fileMtime, formatSize, readFile, type FileContent } from "../lib/api";
import { editorTheme } from "../lib/editorTheme";
import { languageFor } from "../lib/languages";
import { cmPhrases, phraseSlot, relocalize } from "../lib/phrases";
import { codeNav, type CodeNav } from "../lib/symbols";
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
  jump: Jump | undefined;
  /** Markdown 文件显示渲染后的预览(编辑器留着,只是藏起来) */
  preview: boolean;
  /** 右键菜单、跳到定义、返回上一处 */
  nav: CodeNav;
  onOpenFile: (path: string) => void;
  onInfo: (info: FileInfo) => void;
};

const POLL_MS = 1500;

export function CodeView({ root, path, name, visible, jump, preview, nav, onOpenFile, onInfo }: Props) {
  const navRef = useRef(nav);
  navRef.current = nav;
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
  /** 组件还在:切项目时代码窗整个卸掉,还在路上的读文件结果回来就别用了 */
  const alive = useRef(true);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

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
      if (!alive.current) return;
      setError(null);
      setContent(c);
      if (c.kind !== "text") return;
      mtime.current = c.mtime;
      text.current = c.text;
      info.current = { language: lang?.name ?? t("纯文本"), encoding: c.encoding, lines: c.text.split("\n").length };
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
      if (alive.current) setError(String(e));
    }
  };

  useEffect(() => {
    void load();
  }, [path]);

  // 第一次读到文本时建编辑器
  useEffect(() => {
    if (content?.kind !== "text" || view.current || !host.current) return;
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: content.text,
        extensions: [
          codeNav(path, () => navRef.current),
          basicSetup,
          EditorState.readOnly.of(true),
          phrases.current.of(cmPhrases()),
          editorTheme,
          lang ? lang.load() : [],
        ],
      }),
    });
    // 编辑器是读完文件才建的:这时正显示着就让它拿焦点(代码窗一弹出就能 Ctrl+F、方向键翻)
    if (visibleRef.current) view.current.focus();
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
      alive.current = false;
      window.removeEventListener(APPEARANCE_EVENT, remeasure);
      window.removeEventListener(LANG_EVENT, onLang);
      view.current?.destroy();
    };
  }, []);

  // 显示出来时拿一次焦点。只在「显示出来」这一下拿:文件被外面改了重读时不抢,不然正在 Ctrl+F 里打的字会跑进编辑器
  useEffect(() => {
    if (visible) view.current?.focus();
  }, [visible]);

  useEffect(() => {
    if (jump) applyJump(jump);
  }, [jump?.nonce]);

  // 显示出来时:重新量尺寸、报状态栏信息;显示期间隔一会儿看看文件变没变
  useEffect(() => {
    if (!visible) return;
    view.current?.requestMeasure();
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
      <div ref={host} className="cm-host" style={{ display: content?.kind === "text" && !preview ? "block" : "none" }} />
    </div>
  );
}
