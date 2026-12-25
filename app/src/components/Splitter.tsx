// 拖动分隔条:竖着的一条左右拖(侧栏宽度、终端分屏的左右比例),横着的一条上下拖(左栏项目列表和目录树的比例)
import { useRef } from "react";
import { cssPx } from "../lib/appearance";

type Props = {
  /** 拖动时回调鼠标相对起点的位移(像素;竖条是横向位移,横条是纵向位移) */
  onDrag: (delta: number) => void;
  /** 按下时调,用来记住拖动前的尺寸 */
  onStart: () => void;
  onEnd?: () => void;
  /** 横着的一条,上下拖 */
  horizontal?: boolean;
};

export function Splitter({ onDrag, onStart, onEnd, horizontal }: Props) {
  const start = useRef(0);
  const dragClass = horizontal ? "dragging-row" : "dragging-col";
  const pos = (e: React.PointerEvent) => (horizontal ? e.clientY : e.clientX);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    start.current = pos(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    onStart();
    document.body.classList.add(dragClass);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    onDrag(cssPx(pos(e) - start.current));
  };

  // 松手、或者捕获被系统收走(拖到窗口外切走、触屏被打断)都算拖完;只认松手的话后者会一直挂着「拖动中」的光标
  const finish = () => {
    if (!document.body.classList.contains(dragClass)) return;
    document.body.classList.remove(dragClass);
    onEnd?.();
  };

  return (
    <div
      className={`splitter ${horizontal ? "splitter-horizontal" : "splitter-vertical"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        finish();
      }}
      onLostPointerCapture={finish}
    />
  );
}
