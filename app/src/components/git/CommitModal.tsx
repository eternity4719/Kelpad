// 点历史里的一条提交弹出来:上面是提交信息,左边是改了哪些文件,右边是选中文件的对比
import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { fullTime, gitCommitDetail, gitVersions, type CommitDetail, type Versions } from "../../lib/git";
import { baseName } from "../../lib/api";
import { Modal } from "../Modal";
import { useCopy } from "../../hooks/ui";
import { t } from "../../lib/i18n";
import { DiffView } from "./DiffView";
import { Splitter } from "../Splitter";

type Props = {
  root: string;
  hash: string;
  onClose: () => void;
  /** 左边文件列表的宽度,拖中间的分隔条改,跟窗口状态一起存 */
  filesWidth: number;
  setFilesWidth: (w: number) => void;
};

export function CommitModal({ root, hash, onClose, filesWidth, setFilesWidth }: Props) {
  const splitRef = useRef<HTMLDivElement>(null);
  const dragBase = useRef(0);
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const [versions, setVersions] = useState<Versions | null>(null);
  const [copied, copy] = useCopy();

  useEffect(() => {
    let alive = true;
    gitCommitDetail(root, hash)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        setSelected(0);
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [root, hash]);

  const file = detail?.files[selected];

  useEffect(() => {
    if (!file) return;
    // 上下键快速翻文件时,前一个文件的内容晚回来不能盖掉当前这个;换了文件也清掉上一个的报错
    let alive = true;
    setVersions(null);
    setError(null);
    gitVersions(root, file.path, file.orig, hash)
      .then((v) => alive && setVersions(v))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [root, hash, file]);

  // 上下键在文件列表里移动
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!detail || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
      if ((e.target as HTMLElement).closest(".cm-editor")) return;
      e.preventDefault();
      setSelected((i) => Math.max(0, Math.min(detail.files.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  const [subject, ...rest] = (detail?.body ?? "").split("\n");
  const body = rest.join("\n").trim();

  const copyHash = () => void copy(hash);

  const title = (
    <span className="diff-title">
      <span className="hash">{hash.slice(0, 8)}</span>
      <span className="ellipsis">{subject}</span>
    </span>
  );

  const actions = (
    <button className="ghost-btn small" onClick={copyHash}>
      <Copy size={14} /> {copied ? t("已复制") : t("复制提交号")}
    </button>
  );

  return (
    <Modal title={title} onClose={onClose} actions={actions}>
      {error && <div className="placeholder error-text">{error}</div>}
      {detail && (
        <div className="commit-modal">
          <div className="commit-meta">
            <span>{detail.author}</span>
            <span className="dim">{detail.email}</span>
            <span className="dim">{fullTime(detail.time)}</span>
            <span className="dim">{t("{n} 个文件", { n: detail.files.length })}</span>
          </div>
          {body && <pre className="commit-body">{body}</pre>}
          <div className="commit-split" ref={splitRef}>
            <div className="commit-files" style={{ width: filesWidth }}>
              {detail.files.map((f, i) => (
                <div
                  key={f.path + i}
                  className={`change-row${i === selected ? " active" : ""}`}
                  onClick={() => setSelected(i)}
                  title={f.orig ? `${f.orig} → ${f.path}` : f.path}
                >
                  <span className={`status-letter s-${f.status}`}>{f.status}</span>
                  <span className="change-name">{baseName(f.path)}</span>
                  <span className="change-dir">{f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ""}</span>
                </div>
              ))}
            </div>
            <Splitter
              onStart={() => (dragBase.current = filesWidth)}
              onDrag={(d) => {
                // 右边对比至少留 300 像素
                const total = splitRef.current?.clientWidth ?? 1000;
                setFilesWidth(Math.round(Math.min(total - 300, Math.max(140, dragBase.current + d))));
              }}
            />
            <div className="commit-diff">
              {file ? <DiffView versions={versions} name={baseName(file.path)} /> : <div className="placeholder">{t("这次提交没有改文件")}</div>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
