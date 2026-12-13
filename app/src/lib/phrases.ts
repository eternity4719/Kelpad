// CodeMirror 自带界面文字的中文版:搜索面板、折叠、对比视图、报错提示。英文时用它原本的英文
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { getLang } from "./i18n";

/** 按当前界面语言给 CodeMirror 的文字 */
export const cmPhrases = (): Extension => (getLang() === "zh-CN" ? zhPhrases : []);

/** 放进编辑器扩展的可替换槽;切语言时 `relocalize(view, slot)` 换掉 */
export const phraseSlot = () => new Compartment();
export const relocalize = (view: EditorView, slot: Compartment) => view.dispatch({ effects: slot.reconfigure(cmPhrases()) });

const zhPhrases = EditorState.phrases.of({
  // 搜索面板
  Find: "查找",
  Replace: "替换",
  next: "下一个",
  previous: "上一个",
  all: "全部",
  "match case": "区分大小写",
  regexp: "正则",
  "by word": "整词",
  replace: "替换",
  "replace all": "全部替换",
  close: "关闭",
  "current match": "当前匹配",
  "replaced $ matches": "替换了 $ 处",
  "replaced match on line $": "替换了第 $ 行的匹配",
  "on line": "行",
  "Go to line": "跳到行",
  go: "跳转",
  // 折叠
  "Fold line": "折叠",
  "Unfold line": "展开",
  "folded code": "折起来的代码",
  unfold: "展开",
  // 对比视图
  "$ unchanged lines": "$ 行没有改动",
  "Accept": "接受",
  "Reject": "拒绝",
  // 报错
  Diagnostics: "问题",
  "No diagnostics": "没有问题",
});
