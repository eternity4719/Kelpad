// 切分支 / 新建分支的弹窗:输入框过滤,回车切到第一个;没有同名的就能新建
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, GitBranch, GitBranchPlus, Globe } from "lucide-react";
import { gitBranches, gitCheckout, type Branch } from "../../lib/git";
import { Modal } from "../Modal";
import { t } from "../../lib/i18n";

type Props = {
  root: string;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (title: string, detail: string) => void;
};

export function BranchModal({ root, onClose, onDone, onError }: Props) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);

  // 回调每次渲染都是新的,放 ref 里,不然 App 每次重渲染(每 3 秒查 git 状态)都会重读一遍分支
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    gitBranches(root)
      .then(setBranches)
      .catch((e) => report.current(t("读不到分支"), String(e)));
  }, [root]);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return branches.filter((b) => !f || b.name.toLowerCase().includes(f));
  }, [branches, filter]);

  const exact = branches.some((b) => !b.remote && b.name === filter.trim());

  const checkout = async (name: string, create: boolean) => {
    setBusy(true);
    try {
      await gitCheckout(root, name, create);
      onDone(create ? t("已新建并切到 {name}", { name }) : t("已切到 {name}", { name }));
      onClose();
    } catch (e) {
      onError(create ? t("新建分支失败") : t("切换分支失败"), String(e));
    } finally {
      setBusy(false);
    }
  };

  // 远端分支切过去:切到同名本地分支,没有 git 会自动建并跟踪
  const localNameOf = (b: Branch) => (b.remote ? b.name.slice(b.name.indexOf("/") + 1) : b.name);

  const onEnter = () => {
    const name = filter.trim();
    if (!name) return;
    if (shown[0]) {
      void checkout(localNameOf(shown[0]), false);
      return;
    }
    if (!exact) void checkout(name, true);
  };

  return (
    <Modal title={t("切换分支")} onClose={onClose} width="560px" height="62vh">
      <div className="picker">
        <input
          className="picker-input"
          autoFocus
          placeholder={t("输入分支名过滤;回车切过去,没有就新建")}
          value={filter}
          disabled={busy}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter()}
        />
        <div className="picker-list">
          {filter.trim() && !exact && (
            <div className="picker-item" onClick={() => void checkout(filter.trim(), true)}>
              <GitBranchPlus size={15} className="accent" />
              <span>
                {t("新建分支")} <b>{filter.trim()}</b>
              </span>
            </div>
          )}
          {shown.map((b) => (
            <div
              key={(b.remote ? "r:" : "l:") + b.name}
              className={`picker-item${b.current ? " current" : ""}`}
              onClick={() => !b.current && void checkout(localNameOf(b), false)}
            >
              {b.remote ? <Globe size={15} className="dim" /> : <GitBranch size={15} />}
              <span className="ellipsis">{b.name}</span>
              {b.upstream && <span className="dim small">→ {b.upstream}</span>}
              <span className="spacer" />
              {b.current && <Check size={15} className="accent" />}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
