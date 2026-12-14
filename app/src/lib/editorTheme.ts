// 代码查看器的配色:全部读 CSS 变量(lib/themes.ts 按主题写在 :root 上),切主题不用重建编辑器
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

const v = (name: string) => `var(--${name})`;

const theme = EditorView.theme({
  "&": { color: v("text"), backgroundColor: v("bg"), height: "100%" },
  // 字号、粗细由设置决定(lib/appearance.ts 写这两个变量)
  ".cm-scroller": { fontFamily: "var(--font-code)", fontSize: "var(--code-size, 14px)", fontWeight: "var(--code-weight, 400)", lineHeight: "1.6" },
  ".cm-content": { caretColor: v("editor-cursor"), padding: "8px 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: v("editor-cursor") },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: v("editor-selection"),
  },
  ".cm-gutters": { backgroundColor: v("bg"), color: v("editor-gutter"), border: "none", paddingLeft: "6px" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: v("editor-gutter-active") },
  ".cm-activeLine": { backgroundColor: v("editor-active-line") },
  ".cm-foldPlaceholder": { backgroundColor: v("bg-active"), border: "none", color: v("text-dim") },
  ".cm-searchMatch": { backgroundColor: v("editor-search"), outline: `1px solid ${v("editor-search-border")}` },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: v("editor-search-current") },
  ".cm-selectionMatch": { backgroundColor: v("editor-selection-match") },
  ".cm-matchingBracket, .cm-nonmatchingBracket": {
    backgroundColor: v("editor-bracket"),
    outline: `1px solid ${v("editor-bracket-border")}`,
  },
  ".cm-panels": { backgroundColor: v("bg-side"), color: v("text") },
  ".cm-panels.cm-panels-top": { borderBottom: `1px solid ${v("border")}` },
  ".cm-panels.cm-panels-bottom": { borderTop: `1px solid ${v("border")}` },
  ".cm-tooltip": { backgroundColor: v("bg-elev"), border: `1px solid ${v("border-strong")}`, color: v("text") },
});

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], color: v("syn-keyword") },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: v("syn-string") },
  { tag: [t.number, t.bool, t.null, t.atom], color: v("syn-number") },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: v("syn-comment"), fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: v("syn-func") },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], color: v("syn-type") },
  { tag: [t.propertyName, t.definition(t.propertyName)], color: v("syn-prop") },
  { tag: [t.tagName], color: v("syn-tag") },
  { tag: [t.attributeName], color: v("syn-attr") },
  { tag: [t.operator, t.punctuation, t.separator], color: v("syn-op") },
  { tag: [t.constant(t.variableName), t.standard(t.variableName), t.self], color: v("syn-constant") },
  { tag: [t.meta, t.annotation], color: v("syn-meta") },
  { tag: t.heading, color: v("syn-func"), fontWeight: "bold" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.link, color: v("syn-op"), textDecoration: "underline" },
  { tag: t.inserted, color: v("success") },
  { tag: t.deleted, color: v("danger") },
  { tag: t.invalid, color: v("danger") },
]);

export const editorTheme = [theme, syntaxHighlighting(highlight)];
