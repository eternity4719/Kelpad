// 两个版本的对比:默认左右并排,可以切成上下内联;没变的大段自动折起来。带语法高亮、Ctrl+F 搜索
import { useEffect, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { MergeView, goToNextChunk, goToPreviousChunk, unifiedMergeView } from "@codemirror/merge";
import { ArrowDown, ArrowUp, Columns2, Rows2 } from "lucide-react";
import type { Blob, Versions } from "../../lib/git";
import { editorTheme } from "../../lib/editorTheme";
import { languageFor } from "../../lib/languages";
import { cmPhrases } from "../../lib/phrases";
import { t, useLang } from "../../lib/i18n";

const textOf = (b: Blob) => (b.kind === "text" ? b.text : b.kind === "missing" ? "" : null);

const INLINE_KEY = "kelpad.diffInline";
const COLLAPSE = { margin: 3, minSize: 6 };
// 默认只往后扫 500 个字符,一段长改动会整段标成「改了」;放宽到 5000,同时限时 300 毫秒,大文件也不会卡住
const DIFF_CONFIG = { scanLimit: 5000, timeout: 300 };

export function DiffView({ versions, name }: { versions: Versions | null; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const nav = useRef<EditorView | null>(null);
  const [inline, setInline] = useState(() => {
    try {
      return localStorage.getItem(INLINE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const uiLang = useLang();
  const binary = versions && (versions.old.kind === "binary" || versions.new.kind === "binary");
  // 新文件、删掉的文件只有一边,并排时另一半是空的,直接用内联
  const oneSided = versions && (versions.old.kind === "missing" || versions.new.kind === "missing");
  const useInline = inline || !!oneSided;

  useEffect(() => {
    if (!versions || binary || !host.current) return;
    const old = textOf(versions.old) ?? "";
    const now = textOf(versions.new) ?? "";
    const lang = languageFor(name);
    // 自动换行:diff 弹窗里没有横向滚动,长行要折下来才看得全
    const base = [basicSetup, EditorState.readOnly.of(true), EditorView.lineWrapping, cmPhrases(), editorTheme, lang ? lang.load() : []];
    let destroy: () => void;
    if (useInline) {
      const v = new EditorView({
        parent: host.current,
        state: EditorState.create({
          doc: now,
          extensions: [
            ...base,
            unifiedMergeView({ original: old, mergeControls: false, collapseUnchanged: COLLAPSE, diffConfig: DIFF_CONFIG }),
          ],
        }),
      });
      nav.current = v;
      destroy = () => v.destroy();
    } else {
      const mv = new MergeView({
        a: { doc: old, extensions: base },
        b: { doc: now, extensions: base },
        parent: host.current,
        collapseUnchanged: COLLAPSE,
        diffConfig: DIFF_CONFIG,
        gutter: true,
      });
      nav.current = mv.b;
      destroy = () => mv.destroy();
    }
    // 一打开就跳到第一处改动
    requestAnimationFrame(() => nav.current && goToNextChunk(nav.current));
    return () => {
      nav.current = null;
      destroy();
    };
    // 切了界面语言就重建,CodeMirror 自带的文字(「N 行没有改动」)跟着换
  }, [versions, useInline, name, binary, uiLang]);

  const toggle = () => {
    setInline((v) => {
      try {
        localStorage.setItem(INLINE_KEY, v ? "0" : "1");
      } catch {
        // 存不了就只在这次生效
      }
      return !v;
    });
  };

  const go = (next: boolean) => {
    const v = nav.current;
    if (!v) return;
    (next ? goToNextChunk : goToPreviousChunk)(v);
    v.focus();
  };

  return (
    <div className="diff-view">
      <div className="diff-toolbar">
        {versions?.old.kind === "missing" && <span className="badge badge-add">{t("新文件")}</span>}
        {versions?.new.kind === "missing" && <span className="badge badge-del">{t("已删除")}</span>}
        {!binary && !oneSided && (
          <span className="diff-sides">{inline ? t("红色删掉的、绿色新加的") : t("左边改动前,右边改动后")}</span>
        )}
        <span className="spacer" />
        <button className="icon-btn" title={t("上一处改动")} onClick={() => go(false)}>
          <ArrowUp size={15} />
        </button>
        <button className="icon-btn" title={t("下一处改动")} onClick={() => go(true)}>
          <ArrowDown size={15} />
        </button>
        {!oneSided && (
          <button className="icon-btn" title={inline ? t("改成左右并排") : t("改成上下内联")} onClick={toggle}>
            {inline ? <Columns2 size={15} /> : <Rows2 size={15} />}
          </button>
        )}
      </div>
      {!versions && <div className="placeholder">{t("读取中…")}</div>}
      {binary && <div className="placeholder">{t("二进制文件,不显示对比")}</div>}
      <div ref={host} className="diff-host" style={{ display: versions && !binary ? "block" : "none" }} />
    </div>
  );
}
