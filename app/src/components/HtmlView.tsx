// HTML 预览:项目文件夹当网站根目录,像 GitHub Pages 那样经 http 打开,
// 页面里的 css、js、图片按相对路径(和以 / 开头的路径)正常加载;直接双击用 file:// 打开就是这里坏的。
// 桌面版走本机 127.0.0.1 上的预览小服务,网页版走服务器的 /preview/。
// 预览服务单独一个端口,和 Kelpad 不同源:iframe 给 allow-same-origin(页面当正常网站跑,
// 以 / 开头的路径靠完整 Referer 才认得出是哪个项目),页面里的脚本照样碰不到 Kelpad
import { useEffect, useState } from "react";
import { ExternalLink, RotateCw } from "lucide-react";
import { previewUrl } from "../lib/api";
import { openExternal } from "../lib/ipc";
import { t } from "../lib/i18n";

export const isHtml = (name: string) => /\.html?$/i.test(name);

type Props = { root: string; path: string; text: string };

export function HtmlView({ root, path, text }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 换了就重新加载:文件在外面被改了(text 变了)、点刷新 */
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    previewUrl(root, path)
      .then((u) => {
        setUrl(u);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, [root, path]);

  useEffect(() => setNonce((n) => n + 1), [text]);

  if (error) return <div className="html-view-msg dim">{error}</div>;
  if (!url) return null;
  return (
    <div className="html-view">
      <div className="html-view-tools">
        <button className="icon-btn" title={t("刷新")} onClick={() => setNonce((n) => n + 1)}>
          <RotateCw size={14} />
        </button>
        <button className="icon-btn" title={t("在浏览器打开")} onClick={() => void openExternal(url)}>
          <ExternalLink size={14} />
        </button>
      </div>
      <iframe
        key={nonce}
        src={url}
        title={path}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
      />
    </div>
  );
}
