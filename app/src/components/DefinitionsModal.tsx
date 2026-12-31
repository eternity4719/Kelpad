// 跳到定义时同名的有好几处:列出来选,上下键选、回车跳过去
import { useEffect, useRef, useState } from "react";
import { relativePath, type Hit } from "../lib/api";
import { moveSelection, useScrollToSelected } from "../hooks/ui";
import { t } from "../lib/i18n";
import { HitText } from "./SearchModal";
import { Modal } from "./Modal";

type Props = { root: string; name: string; hits: Hit[]; onOpen: (h: Hit) => void; onClose: () => void };

export function DefinitionsModal({ root, name, hits, onOpen, onClose }: Props) {
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useScrollToSelected(list, sel);
  useEffect(() => list.current?.focus(), []);

  return (
    <Modal title={t("「{name}」有 {n} 处定义", { name, n: hits.length })} onClose={onClose} width="820px" height="auto">
      <div className="picker definitions">
        <div
          className="picker-list"
          ref={list}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (moveSelection(e, hits.length, setSel)) return;
            if (e.key === "Enter") onOpen(hits[sel]);
          }}
        >
          {hits.map((h, i) => (
            <div
              key={`${h.path}:${h.line}:${h.col}`}
              className={`picker-item${i === sel ? " selected" : ""}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => onOpen(h)}
            >
              <HitText h={h} />
              <span className="qo-dir">
                {relativePath(root, h.path)}:{h.line}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
