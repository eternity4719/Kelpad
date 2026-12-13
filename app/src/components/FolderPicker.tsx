// 网页版的「选择项目文件夹」:浏览器选不了服务器上的文件夹,自己列目录。
// 从 KELPAD_WORKSPACE(Docker 里是 /workspace)开始,点文件夹进去,上面能直接输路径
import { useEffect, useState } from "react";
import { ArrowUp, Folder } from "lucide-react";
import { Modal } from "./Modal";
import { listDir, lastSep, type Entry } from "../lib/api";
import { WORKSPACE } from "../lib/ipc";
import { t } from "../lib/i18n";

type Props = { onPick: (dir: string) => void; onClose: () => void };

export function FolderPicker({ onPick, onClose }: Props) {
  const [dir, setDir] = useState(WORKSPACE || "/");
  const [input, setInput] = useState(dir);
  const [dirs, setDirs] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // 连点几层时,前面那层的列表晚回来不能盖掉现在这层
    let alive = true;
    setInput(dir);
    listDir(dir)
      .then((list) => {
        if (!alive) return;
        setDirs(list.filter((e) => e.dir));
        setError(null);
      })
      .catch((e) => {
        if (!alive) return;
        setDirs([]);
        setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [dir]);

  const cut = lastSep(dir.replace(/[\\/]+$/, ""));
  const parent = cut > 0 ? dir.slice(0, cut) : cut === 0 ? dir.slice(0, 1) : null;

  const actions = (
    <button className="primary-btn small" disabled={!!error} onClick={() => onPick(dir)}>
      {t("打开这个文件夹")}
    </button>
  );

  return (
    <Modal title={t("选择项目文件夹")} onClose={onClose} width="640px" height="70vh" actions={actions}>
      <div className="folder-picker">
        <div className="folder-picker-bar">
          <button className="icon-btn" title={t("上一级")} disabled={!parent || parent === dir} onClick={() => parent && setDir(parent)}>
            <ArrowUp size={16} />
          </button>
          <input
            value={input}
            spellCheck={false}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setDir(input.trim() || "/")}
          />
        </div>
        {error && <p className="dim small folder-picker-msg">{error}</p>}
        {!error && dirs.length === 0 && <p className="dim small folder-picker-msg">{t("这里没有子文件夹")}</p>}
        <div className="folder-picker-list">
          {dirs.map((d) => (
            <div key={d.path} className="folder-picker-item" onClick={() => setDir(d.path)} onDoubleClick={() => onPick(d.path)}>
              <Folder size={15} />
              <span>{d.name}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
