// Ctrl+Shift+F 全项目搜索:按 .gitignore 跳过构建产物;结果按文件分组,点一行打开文件跳到那里
import { useEffect, useMemo, useRef, useState } from "react";
import { CaseSensitive, Loader2, Regex } from "lucide-react";
import { call } from "../lib/ipc";
import { lastSep } from "../lib/api";
import { Modal } from "./Modal";
import { t } from "../lib/i18n";

type Hit = { path: string; line: number; col: number; len: number; text: string };

/** 一行结果:去掉行首缩进,命中的那段标亮;命中太靠后就从命中前一点开始显示 */
function HitText({ h }: { h: Hit }) {
  const indent = h.text.length - h.text.trimStart().length;
  let from = indent;
  if (h.col - from > 60) from = h.col - 30;
  const start = Math.max(h.col, from);
  return (
    <span className="hit-text">
      {from > indent && "…"}
      {h.text.slice(from, start)}
      <mark>{h.text.slice(start, h.col + h.len)}</mark>
      {h.text.slice(h.col + h.len)}
    </span>
  );
}
type Result = { hits: Hit[]; truncated: boolean };

type Props = {
  root: string;
  initial: string;
  onOpen: (rel: string, line: number, col: number) => void;
  onClose: () => void;
};

let lastQuery = "";

export function SearchModal({ root, initial, onOpen, onClose }: Props) {
  const [query, setQuery] = useState(initial || lastQuery);
  const [regex, setRegex] = useState(false);
  const [cased, setCased] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  // 停止输入 300 毫秒后搜
  useEffect(() => {
    lastQuery = query;
    if (query.trim().length < 2) {
      // 还在路上的那次作废:不然删到一个字后,前面那次的结果晚回来又显示出来、转圈也停不了
      seq.current++;
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    const my = ++seq.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      call<Result>("search_text", { root, query, regex, caseSensitive: cased })
        .then((r) => {
          if (my !== seq.current) return;
          setResult(r);
          setError(null);
        })
        .catch((e) => my === seq.current && setError(String(e)))
        .finally(() => my === seq.current && setLoading(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [root, query, regex, cased]);

  const groups = useMemo(() => {
    const map = new Map<string, Hit[]>();
    for (const h of result?.hits ?? []) {
      const list = map.get(h.path) ?? [];
      list.push(h);
      map.set(h.path, list);
    }
    return [...map.entries()];
  }, [result]);

  const title = (
    <span className="diff-title">
      {t("全项目搜索")}
      {result && (
        <span className="dim small">
          {t("{files} 个文件 · {hits} 处", { files: groups.length, hits: result.hits.length })}
          {result.truncated ? t("(只显示前这么多)") : ""}
        </span>
      )}
    </span>
  );

  return (
    <Modal title={title} onClose={onClose} width="900px" height="80vh">
      <div className="search">
        <div className="search-bar">
          <input
            className="picker-input"
            autoFocus
            placeholder={t("搜索整个项目(至少两个字)")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className={`toggle${cased ? " on" : ""}`} title={t("区分大小写")} onClick={() => setCased((v) => !v)}>
            <CaseSensitive size={16} />
          </button>
          <button className={`toggle${regex ? " on" : ""}`} title={t("正则表达式")} onClick={() => setRegex((v) => !v)}>
            <Regex size={16} />
          </button>
          {loading && <Loader2 size={16} className="spin dim" />}
        </div>
        {error && <div className="panel-empty error-text">{error}</div>}
        <div className="search-results">
          {groups.map(([path, hits]) => (
            <div key={path} className="search-group">
              <div className="search-file">
                <span>{path.slice(lastSep(path) + 1)}</span>
                <span className="dim small">{path}</span>
                <span className="count">{hits.length}</span>
              </div>
              {hits.map((h, i) => (
                <div key={i} className="search-hit" onClick={() => onOpen(h.path, h.line, h.col)}>
                  <span className="hit-line">{h.line}</span>
                  <HitText h={h} />
                </div>
              ))}
            </div>
          ))}
          {result && result.hits.length === 0 && <div className="panel-empty">{t("没找到")}</div>}
        </div>
      </div>
    </Modal>
  );
}
