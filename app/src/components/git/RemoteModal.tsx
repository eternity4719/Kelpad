// 远端仓库弹窗:列出每个远端的名字和地址(推送地址不同时也列出来),能复制、能在浏览器打开。
// 地址里的账号密码、令牌后端已经换成 ***
import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Globe } from "lucide-react";
import { gitRemotes, openUrl, webUrlOf, type Remote } from "../../lib/git";
import { t } from "../../lib/i18n";
import { Modal } from "../Modal";

type Props = {
  root: string;
  /** 当前分支跟踪的远端分支(origin/main),没有为 null */
  upstream: string | null;
  onError: (title: string, detail: string) => void;
  onClose: () => void;
};

function UrlRow({ label, url, onError }: { label?: string; url: string; onError: Props["onError"] }) {
  const [copied, setCopied] = useState(false);
  const web = webUrlOf(url);
  const copy = () => {
    void navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div className="remote-url">
      {label && <span className="dim small remote-url-label">{label}</span>}
      <code className="remote-url-text">{url}</code>
      <button className="icon-btn" title={t("复制地址")} onClick={copy}>
        {copied ? <Check size={14} className="accent" /> : <Copy size={14} />}
      </button>
      {web && (
        <button
          className="icon-btn"
          title={t("在浏览器打开")}
          onClick={() => openUrl(web).catch((e) => onError(t("在浏览器打开"), String(e)))}
        >
          <ExternalLink size={14} />
        </button>
      )}
    </div>
  );
}

export function RemoteModal({ root, upstream, onError, onClose }: Props) {
  const [remotes, setRemotes] = useState<Remote[] | null>(null);
  // 回调每次渲染都是新的,放 ref 里,别让它触发重新读取
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    gitRemotes(root)
      .then(setRemotes)
      .catch((e) => {
        setRemotes([]);
        report.current(t("远端仓库"), String(e));
      });
  }, [root]);

  return (
    <Modal title={t("远端仓库")} onClose={onClose} width="760px" height="auto">
      <div className="remotes">
        <p className="dim small remote-tip">
          {upstream
            ? t("当前分支跟踪 {upstream}", { upstream })
            : t("当前分支没有跟踪远端分支,第一次推送会推到 origin 并建立跟踪")}
        </p>
        {remotes === null && <div className="panel-empty">{t("读取中…")}</div>}
        {remotes?.length === 0 && <div className="panel-empty">{t("这个仓库还没有配置远端")}</div>}
        {remotes?.map((r) => (
          <div key={r.name} className="remote">
            <div className="remote-name">
              <Globe size={14} className="accent" />
              <b>{r.name}</b>
            </div>
            {r.push && r.push !== r.fetch ? (
              <>
                <UrlRow label={t("拉取地址")} url={r.fetch} onError={onError} />
                <UrlRow label={t("推送地址")} url={r.push} onError={onError} />
              </>
            ) : (
              <UrlRow url={r.fetch} onError={onError} />
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
