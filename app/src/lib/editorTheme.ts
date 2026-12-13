// 代码查看器的配色:深色底,配色取向接近 One Dark,主色和整个界面的海藻绿呼应
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

const c = {
  bg: "#16181d",
  gutter: "#5a6070",
  text: "#d4d8e0",
  selection: "#2b4a45",
  activeLine: "#1d2026",
  cursor: "#5eead4",
  keyword: "#c792ea",
  string: "#a5d6a7",
  number: "#f2a46b",
  comment: "#6b7382",
  func: "#7cc7ff",
  type: "#ffcb6b",
  prop: "#e6b673",
  tag: "#f07178",
  attr: "#c3a6ff",
  op: "#89ddff",
  constant: "#ff9d7a",
};

const theme = EditorView.theme(
  {
    "&": { color: c.text, backgroundColor: c.bg, height: "100%" },
    // 字号由设置决定(lib/appearance.ts 写这个变量)
    ".cm-scroller": { fontFamily: "var(--font-code)", fontSize: "var(--code-size, 14px)", lineHeight: "1.6" },
    ".cm-content": { caretColor: c.cursor, padding: "8px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: c.cursor },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
      { backgroundColor: c.selection },
    ".cm-gutters": { backgroundColor: c.bg, color: c.gutter, border: "none", paddingLeft: "6px" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#aab2c0" },
    ".cm-activeLine": { backgroundColor: c.activeLine },
    ".cm-foldPlaceholder": { backgroundColor: "#2a2e37", border: "none", color: "#aab2c0" },
    ".cm-searchMatch": { backgroundColor: "#4a3f1c", outline: "1px solid #8a7330" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "#6b5a1f" },
    ".cm-selectionMatch": { backgroundColor: "#2a3640" },
    ".cm-matchingBracket, .cm-nonmatchingBracket": { backgroundColor: "#2f3a3a", outline: "1px solid #3e5753" },
    ".cm-panels": { backgroundColor: "#1d2026", color: c.text },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid #2a2e37" },
    ".cm-panels.cm-panels-bottom": { borderTop: "1px solid #2a2e37" },
    ".cm-tooltip": { backgroundColor: "#22262e", border: "1px solid #333844" },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], color: c.keyword },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: c.string },
  { tag: [t.number, t.bool, t.null, t.atom], color: c.number },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: c.comment, fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: c.func },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], color: c.type },
  { tag: [t.propertyName, t.definition(t.propertyName)], color: c.prop },
  { tag: [t.tagName], color: c.tag },
  { tag: [t.attributeName], color: c.attr },
  { tag: [t.operator, t.punctuation, t.separator], color: c.op },
  { tag: [t.constant(t.variableName), t.standard(t.variableName), t.self], color: c.constant },
  { tag: [t.meta, t.annotation], color: "#82aaff" },
  { tag: t.heading, color: c.func, fontWeight: "bold" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.link, color: c.op, textDecoration: "underline" },
  { tag: t.inserted, color: "#a5d6a7" },
  { tag: t.deleted, color: "#f07178" },
  { tag: t.invalid, color: "#ff5370" },
]);

export const editorTheme = [theme, syntaxHighlighting(highlight)];
