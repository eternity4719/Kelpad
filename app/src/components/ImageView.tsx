// 图片预览:png、jpg、gif、webp、svg、ico、bmp 直接显示。默认缩到放得下,点一下看原始大小;
// 文件被外面改了(重新生成截图)会自动刷新
import { useEffect, useState } from "react";
import { fileUrl } from "../lib/ipc";
import { fileMtime } from "../lib/api";
import { t } from "../lib/i18n";
import type { FileInfo } from "./CodeView";

export const isImage = (name: string) => /\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i.test(name);

type Props = { path: string; visible: boolean; onInfo: (info: FileInfo) => void };

const POLL_MS = 1500;

export function ImageView({ path, visible, onInfo }: Props) {
  const [mtime, setMtime] = useState<number | null>(null);
  const [actual, setActual] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const check = async () => {
      if (!document.hasFocus()) return;
      const m = await fileMtime(path);
      setMtime((old) => (old === m ? old : m));
    };
    void check();
    const timer = window.setInterval(check, POLL_MS);
    return () => window.clearInterval(timer);
  }, [visible, path]);

  useEffect(() => {
    if (visible && size) onInfo({ language: t("图片"), encoding: `${size.w} × ${size.h}`, lines: -1 });
  }, [visible, size]);

  // 文件变了重新试:刚才打不开的(写到一半、格式坏了)重新生成后要能显示出来
  useEffect(() => setError(false), [mtime]);

  // 修改时间拼进地址,文件变了浏览器就不用旧缓存
  const url = fileUrl(path);
  const src = `${url}${url.includes("?") ? "&" : "?"}v=${mtime ?? 0}`;

  return (
    <div className="image-view" style={{ display: visible ? "flex" : "none" }}>
      {error ? (
        <div className="placeholder">{t("图片打不开")}</div>
      ) : (
        <img
          src={src}
          className={actual ? "actual" : "fit"}
          title={actual ? t("点一下缩到放得下") : t("点一下看原始大小")}
          onClick={() => setActual((a) => !a)}
          onLoad={(e) => {
            setError(false);
            setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
          }}
          onError={() => setError(true)}
        />
      )}
    </div>
  );
}
