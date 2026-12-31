// 代码里点中了哪个名字,以及编辑器上触发跳转的几个入口:Ctrl+点击、F12、右键菜单、Alt+← 返回。
// 怎么找定义、找到几处怎么办在 App 里,这里只管认名字
import { Prec, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { modKey } from "./ipc";

/** 代码里的一个位置:完整路径,行从 1 数,列从 0 数(UTF-16) */
export type Place = { path: string; line: number; col: number };

/** 点中的名字和它的位置 */
export type CodeSymbol = Place & { name: string };

export type CodeMenu = {
  x: number;
  y: number;
  symbol: CodeSymbol | null;
  /** 右键时选中着的文字(点在选中的那段上才有) */
  selected: string;
};

export type CodeNav = {
  onGoto: (s: CodeSymbol) => void;
  onBack: () => void;
  onMenu: (m: CodeMenu) => void;
};

const IDENTIFIER = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;

function toSymbol(view: EditorView, path: string, from: number, to: number): CodeSymbol | null {
  const name = view.state.sliceDoc(from, to);
  if (!IDENTIFIER.test(name)) return null;
  const line = view.state.doc.lineAt(from);
  return { path, name, line: line.number, col: from - line.from };
}

const symbolAt = (view: EditorView, path: string, pos: number) => {
  const word = view.state.wordAt(pos);
  return word && toSymbol(view, path, word.from, word.to);
};

/** 鼠标下面的名字;点在行尾后面的空白上时编辑器会给最近的那个词,不算 */
function symbolUnder(view: EditorView, path: string, e: MouseEvent): CodeSymbol | null {
  const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
  const word = pos === null ? null : view.state.wordAt(pos);
  if (!word) return null;
  const left = view.coordsAtPos(word.from, 1);
  const right = view.coordsAtPos(word.to, -1);
  if (!left || !right || e.clientX < left.left || e.clientX > right.right) return null;
  return toSymbol(view, path, word.from, word.to);
}

/** nav 每次现取:编辑器只建一次,界面那边的回调一直在换 */
export function codeNav(path: string, nav: () => CodeNav): Extension {
  return [
    EditorView.domEventHandlers({
      mousedown: (e, view) => {
        if (e.button !== 0 || !modKey(e)) return false;
        const symbol = symbolUnder(view, path, e);
        if (!symbol) return false;
        e.preventDefault();
        nav().onGoto(symbol);
        return true;
      },
      contextmenu: (e, view) => {
        e.preventDefault();
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        const { from, to, empty } = view.state.selection.main;
        const onSelection = !empty && pos !== null && pos >= from && pos <= to;
        const symbol = onSelection ? toSymbol(view, path, from, to) : symbolUnder(view, path, e);
        nav().onMenu({ x: e.clientX, y: e.clientY, symbol, selected: onSelection ? view.state.sliceDoc(from, to) : "" });
        return true;
      },
    }),
    // 要排在自带的快捷键前面:Alt+← 自带的是「按语法移动光标」
    Prec.highest(
      keymap.of([
        {
          key: "F12",
          preventDefault: true,
          run: (view) => {
            const symbol = symbolAt(view, path, view.state.selection.main.head);
            if (symbol) nav().onGoto(symbol);
            return true;
          },
        },
        {
          // 没有上一处也拦下:网页版里浏览器会当成「后退」离开页面,终端就全没了
          key: "Alt-ArrowLeft",
          preventDefault: true,
          run: () => {
            nav().onBack();
            return true;
          },
        },
      ]),
    ),
  ];
}
