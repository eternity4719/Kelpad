// 拖动分隔条(竖着的一条,左右拖):改侧栏宽度、终端分屏的左右比例
import { useRef } from "react";

type Props = {
  /** 拖动时回调鼠标相对起点的横向位移(像素) */
  onDrag: (delta: number) => void;
  /** 按下时调,用来记住拖动前的尺寸 */
  onStart: () => void;
  onEnd?: () => void;
};

export function Splitter({ onDrag, onStart, onEnd }: Props) {
  const start = useRef(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    start.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    onStart();
    document.body.classList.add("dragging-col");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    onDrag(e.clientX - start.current);
  };

  // 松手、或者捕获被系统收走(拖到窗口外切走、触屏被打断)都算拖完;只认松手的话后者会一直挂着「拖动中」的光标
  const finish = () => {
    if (!document.body.classList.contains("dragging-col")) return;
    document.body.classList.remove("dragging-col");
    onEnd?.();
  };

  return (
    <div
      className="splitter splitter-vertical"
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
