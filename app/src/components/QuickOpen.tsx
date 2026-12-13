// Ctrl+P 快速打开:输几个字母模糊匹配文件名,上下键选、回车打开
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./Modal";
import { lastSep, listFiles } from "../lib/api";
import { t } from "../lib/i18n";
import { moveSelection, useScrollToSelected } from "../hooks/ui";

type Props = { root: string; onOpen: (rel: string) => void; onClose: () => void };

const MAX_SHOWN = 60;

/** 文件列表读回来时算好一次:小写、文件名从哪开始。几万个文件每按一个键都重算一遍会卡 */
type Prepared = { path: string; lower: string; nameStart: number };

/** 从 start 开始按子序列匹配:连续、在词首(大写、分隔符后)的命中加分;匹配不上返回 null */
function matchFrom({ path, lower: p, nameStart }: Prepared, q: string, start: number): { score: number; marks: number[] } | null {
  let s = 0;
  let pi = start;
  let prev = -2;
  const marks: number[] = [];
  for (const ch of q) {
    const found = p.indexOf(ch, pi);
    if (found < 0) return null;
    marks.push(found);
    if (found === prev + 1) s += 6;
    if (found >= nameStart) s += 4;
    const before = path[found - 1] ?? "\\";
    if (/[\\/._-]/.test(before) || (path[found] !== p[found] && before === before.toLowerCase())) s += 5;
    s -= Math.min(found - pi, 10) * 0.3;
    prev = found;
    pi = found + 1;
  }
  return { score: s - p.length * 0.02, marks };
}

/** 先只在文件名里找,找全了分更高;找不全再在整条路径里找。q 已经是小写、去掉空白的 */
function score(f: Prepared, q: string): { score: number; marks: number[] } | null {
  if (!q) return { score: 0, marks: [] };
  const inName = matchFrom(f, q, f.nameStart);
  if (inName) return { score: inName.score + 20, marks: inName.marks };
  return matchFrom(f, q, 0);
}

function Highlighted({ text, marks, offset }: { text: string; marks: number[]; offset: number }) {
  const set = new Set(marks.map((m) => m - offset));
  return (
    <>
      {[...text].map((ch, i) => (set.has(i) ? <b key={i}>{ch}</b> : <span key={i}>{ch}</span>))}
    </>
  );
}

export function QuickOpen({ root, onOpen, onClose }: Props) {
  const [files, setFiles] = useState<Prepared[] | null>(null);
  const [query, setQuery] = useState("");
  // 打字优先:结果列表晚一拍跟上,文件多时输入框不卡
  const deferred = useDeferredValue(query);
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listFiles(root)
      .then((list) => setFiles(list.map((path) => ({ path, lower: path.toLowerCase(), nameStart: lastSep(path) + 1 }))))
      .catch(() => setFiles([]));
  }, [root]);

  const results = useMemo(() => {
    if (!files) return [];
    const q = deferred.toLowerCase().replace(/\s+/g, "");
    const scored = [];
    for (const f of files) {
      const r = score(f, q);
      if (r) scored.push({ path: f.path, ...r });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, MAX_SHOWN);
  }, [files, deferred]);

  useEffect(() => setSel(0), [deferred]);
  useScrollToSelected(list, sel);

  const pick = (i: number) => {
    const r = results[i];
    if (!r) return;
    // 先关自己再开文件:开文件会弹出代码窗,反过来的话代码窗刚弹出就被这里关掉
    onClose();
    onOpen(r.path);
  };

  return (
    <Modal title="" bare onClose={onClose} width="640px" height="auto">
      <div className="picker quick-open">
        <input
          className="picker-input"
          autoFocus
          placeholder={files ? t("在 {n} 个文件里找…", { n: files.length }) : t("正在列出文件…")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (moveSelection(e, results.length, setSel)) return;
            if (e.key === "Enter") pick(sel);
          }}
        />
        <div className="picker-list" ref={list}>
          {results.map((r, i) => {
            const cut = lastSep(r.path) + 1;
            return (
              <div
                key={r.path}
                className={`picker-item${i === sel ? " selected" : ""}`}
                onMouseEnter={() => setSel(i)}
                onClick={() => pick(i)}
              >
                <span className="qo-name">
                  <Highlighted text={r.path.slice(cut)} marks={r.marks} offset={cut} />
                </span>
                <span className="qo-dir">
                  <Highlighted text={r.path.slice(0, cut)} marks={r.marks} offset={0} />
                </span>
              </div>
            );
          })}
          {files && results.length === 0 && <div className="panel-empty">{t("没有匹配的文件")}</div>}
        </div>
      </div>
    </Modal>
  );
}
