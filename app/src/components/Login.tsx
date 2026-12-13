// 网页版登录页:密码就是启动容器时设的 KELPAD_PASSWORD
import { useState } from "react";
import { Logo } from "./Logo";
import { login } from "../lib/ipc";
import { t } from "../lib/i18n";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    const ok = await login(password).catch(() => false);
    setBusy(false);
    if (ok) return onDone();
    setError(true);
    setPassword("");
  };

  return (
    <div className="login-page">
      <form
        className="login-box"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="login-brand">
          <Logo size={32} /> Kelpad
        </div>
        <input
          type="password"
          autoFocus
          placeholder={t("密码")}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(false);
          }}
        />
        {error && <p className="login-error">{t("密码不对")}</p>}
        <button className="primary-btn" type="submit" disabled={busy || !password}>
          {t("登录")}
        </button>
      </form>
    </div>
  );
}
