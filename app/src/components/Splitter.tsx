// 拖动分隔条:横着拖改侧栏宽度,竖着拖改代码区和终端的高度比
import { useRef } from "react";

type Props = {
  direction: "vertical" | "horizontal";
  /** 拖动时回调鼠标相对起点的位移(像素) */
  onDrag: (delta: number) => void;
  /** 按下时调,用来记住拖动前的尺寸 */
  onStart: () => void;
  onEnd?: () => void;
};

export function Splitter({ direction, onDrag, onStart, onEnd }: Props) {
  const start = useRef(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    start.current = direction === "vertical" ? e.clientX : e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
    onStart();
    document.body.classList.add(direction === "vertical" ? "dragging-col" : "dragging-row");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const pos = direction === "vertical" ? e.clientX : e.clientY;
    onDrag(pos - start.current);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove("dragging-col", "dragging-row");
    onEnd?.();
  };

  return (
    <div
      className={`splitter splitter-${direction}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    />
  );
}
