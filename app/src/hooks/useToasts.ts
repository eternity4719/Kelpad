// 右下角提示的状态:成功和普通提示 4 秒后自己消失,出错的留 15 秒
import { useCallback, useRef, useState } from "react";
import type { Toast } from "../components/Toasts";

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const close = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (kind: Toast["kind"], title: string, detail?: string) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-4), { id, kind, title, detail }]);
      window.setTimeout(() => close(id), kind === "error" ? 15000 : 4000);
    },
    [close],
  );

  return { toasts, toast, close };
}
