// 只读看代码:CodeMirror 6,带行号、折叠、Ctrl+F 搜索。文件被外面改了(cc 写代码、git 切分支)会自动重读,滚动位置不丢
import { useEffect, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { fileMtime, formatSize, readFile, type FileContent } from "../lib/api";
import { editorTheme } from "../lib/editorTheme";
import { languageFor } from "../lib/languages";

type Props = {
  path: string;
  name: string;
  visible: boolean;
  onInfo: (info: FileInfo) => void;
};

export type FileInfo = { language: string; encoding: string; lines: number };

const POLL_MS = 1500;

export function CodeView({ path, name, visible, onInfo }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const mtime = useRef(0);
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lang = languageFor(name);
  const info = useRef<FileInfo | null>(null);

  // 读文件;已经有编辑器就只换内容
  const load = async () => {
    try {
      const c = await readFile(path);
      setError(null);
      setContent(c);
      if (c.kind !== "text") return;
      mtime.current = c.mtime;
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
      info.current = { language: lang?.name ?? "纯文本", encoding: c.encoding, lines: c.text.split("\n").length };
    } catch (e) {
      setError(String(e));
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
        extensions: [basicSetup, EditorState.readOnly.of(true), editorTheme, lang ? lang.load() : []],
      }),
    });
  }, [content]);

  useEffect(() => () => view.current?.destroy(), []);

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
      {content?.kind === "binary" && <div className="placeholder">二进制文件({formatSize(content.size)}),不预览</div>}
      {content?.kind === "tooLarge" && <div className="placeholder">文件太大({formatSize(content.size)}),不打开</div>}
      <div ref={host} className="cm-host" style={{ display: content?.kind === "text" ? "block" : "none" }} />
    </div>
  );
}
