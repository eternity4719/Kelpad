// 设置弹窗,分几段:外观(主题、语言)、字体和字号(界面文字 / 代码窗 / 终端各一行)、AI 接入(MCP)、其他。
// 改了立刻生效,停手半秒自动保存;Git 远端参数、自定义状态栏这些不常改的还是手写 settings.json,这里留个按钮用记事本打开
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Copy, FileJson, Minus, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import { applyAppearance, DEFAULTS, EMPTY, LIMITS, listFonts, saveAppearance, WEIGHTS, type Appearance } from "../lib/appearance";
import { openSettings } from "../lib/api";
import { FontPicker } from "./FontPicker";
import { LANG_OPTIONS, t } from "../lib/i18n";
import { contextMenuEnabled, setContextMenu } from "../lib/api";
import { call, IS_MAC_APP, IS_TAURI } from "../lib/ipc";
import { themeById } from "../lib/themes";
import { Modal } from "./Modal";
import { ThemeSwatches } from "./ThemePicker";
import { useCopy } from "../hooks/ui";

type Props = {
  initial: Appearance;
  onChange: (a: Appearance) => void;
  onError: (title: string, detail: string) => void;
  /** 打开主题选择(选完回到设置) */
  onPickTheme: () => void;
  onClose: () => void;
};

type Row = {
  label: string;
  hint: string;
  fontKey: "uiFont" | "codeFont" | "termFont";
  sizeKey: "uiSize" | "codeSize" | "termSize";
  weightKey: "uiWeight" | "codeWeight" | "termWeight";
  defaultFont: string;
  defaultSize: number;
  limits: readonly [number, number];
  mono: boolean;
};

const ROWS: Row[] = [
  { label: "界面文字", hint: "按钮、目录树、标签页、弹窗里的字。字号会把整个界面一起放大缩小", fontKey: "uiFont", sizeKey: "uiSize", weightKey: "uiWeight", defaultFont: "JetBrains Mono", defaultSize: DEFAULTS.uiSize, limits: LIMITS.ui, mono: false },
  { label: "代码窗", hint: "看代码、看 diff 时的字", fontKey: "codeFont", sizeKey: "codeSize", weightKey: "codeWeight", defaultFont: "JetBrains Mono", defaultSize: DEFAULTS.codeSize, limits: LIMITS.code, mono: true },
  { label: "终端", hint: "终端里的字。建议用等宽字体,不然字会对不齐", fontKey: "termFont", sizeKey: "termSize", weightKey: "termWeight", defaultFont: "JetBrains Mono", defaultSize: DEFAULTS.termSize, limits: LIMITS.term, mono: true },
];

const SAMPLE = "Kelpad 预览 0123456789 {}[]()=> 中文字形"; // i18n-ignore 中英混排看字体效果,不翻

export function SettingsModal({ initial, onChange, onError, onPickTheme, onClose }: Props) {
  const [a, setA] = useState<Appearance>(initial);
  const [fonts, setFonts] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);

  /** 资源管理器右键菜单开没开;null = 还没查到 */
  const [menuOn, setMenuOn] = useState<boolean | null>(null);

  /** MCP 服务:地址和口令(拼接入命令用);url 为空就是没起来 */
  const [mcp, setMcp] = useState<{ url: string | null; token: string; error: string | null } | null>(null);
  const [copied, copy] = useCopy();

  useEffect(() => {
    void listFonts().then(setFonts);
    if (IS_TAURI && !IS_MAC_APP) void contextMenuEnabled().then(setMenuOn);
    void call<{ token: string; port: number | null; error: string | null }>("mcp_info").then((info) => {
      // 桌面版单独听本机一个端口;网页版挂在自己地址的 /mcp 下
      const url = IS_TAURI ? (info.port ? `http://127.0.0.1:${info.port}/mcp` : null) : `${location.origin}/mcp`;
      setMcp({ url, token: info.token, error: info.error });
    }).catch((e) => setMcp({ url: null, token: "", error: String(e) }));
  }, []);

  const update = (next: Appearance) => {
    setA(next);
    applyAppearance(next);
    onChange(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveAppearance(next).catch((e) => onError(t("保存设置失败"), String(e)));
    }, 500);
  };

  const setSize = (row: Row, value: number) => {
    if (Number.isNaN(value)) return;
    const [lo, hi] = row.limits;
    const v = Math.min(hi, Math.max(lo, Math.round(value)));
    update({ ...a, [row.sizeKey]: v === row.defaultSize ? null : v });
  };

  const theme = themeById(a.theme);

  const actions = IS_TAURI && (
    <button className="ghost-btn small" onClick={() => void openSettings()} title={t("Git 远端参数、自定义状态栏这些在 settings.json 里手写")}>
      <FileJson size={14} /> {t("编辑 settings.json")}
    </button>
  );

  return (
    <Modal title={t("设置")} onClose={onClose} width="720px" height="auto" actions={actions}>
      <div className="settings">
        <h3 className="settings-section">{t("外观")}</h3>
        <div className="setting-line">
          <div className="setting-label">
            <b>{t("主题")}</b>
            <span className="dim small">{t("界面、代码、终端的配色;也可以按 Ctrl+K 再按 Ctrl+T 打开")}</span>
          </div>
          <button className="theme-button" onClick={onPickTheme}>
            {theme.dark ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme.name}</span>
            <ThemeSwatches theme={theme} />
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="setting-line">
          <div className="setting-label">
            <b>{t("文件打开方式")}</b>
            <span className="dim small">{t("弹窗:看完 Esc 回到终端;同一排标签:文件和终端排在一起,点哪个看哪个")}</span>
          </div>
          <span className="seg lang-seg">
            {(["popup", "tabs"] as const).map((mode) => (
              <button
                key={mode}
                className={(a.codeLayout ?? "popup") === mode ? "on" : ""}
                onClick={() => update({ ...a, codeLayout: mode === "popup" ? null : mode })}
              >
                {mode === "popup" ? t("弹窗") : t("和终端同一排标签")}
              </button>
            ))}
          </span>
        </div>
        <div className="setting-line">
          <div className="setting-label">
            <b>{t("语言")}</b>
            <span className="dim small">{t("界面文字用哪种语言")}</span>
          </div>
          <span className="seg lang-seg">
            {LANG_OPTIONS.map((o) => (
              <button key={o.id ?? "auto"} className={a.language === o.id ? "on" : ""} onClick={() => update({ ...a, language: o.id })}>
                {/* 语言名用它自己的写法,不跟着翻;只有「跟随系统」翻 */}
                {o.id ? o.label : t(o.label)}
              </button>
            ))}
          </span>
        </div>

        <div className="settings-section-head">
          <h3 className="settings-section">{t("字体和字号")}</h3>
          {/* 恢复的只是字体字号,主题和语言留着 */}
          <button
            className="ghost-btn small"
            onClick={() => update({ ...EMPTY, language: a.language, theme: a.theme })}
          >
            <RotateCcw size={13} /> {t("恢复默认字体字号")}
          </button>
        </div>
        <p className="dim small settings-tip">
          {t("三处分开设:界面上的文字、代码窗、终端。左边选字体(可以从本机装的字体里挑,也可以直接输入名字,没装的会退回默认),右边调字号和粗细。")}
        </p>
        {ROWS.map((row) => {
          const font = a[row.fontKey];
          const size = a[row.sizeKey] ?? row.defaultSize;
          const weight = a[row.weightKey] ?? DEFAULTS.weight;
          return (
            <div key={row.label} className="setting-row">
              <div className="setting-label">
                <b>{t(row.label)}</b>
                <span className="dim small">{t(row.hint)}</span>
              </div>
              <div className="setting-controls">
                <span className="control-label">{t("字体")}</span>
                <FontPicker
                  value={font}
                  placeholder={t("默认({font})", { font: row.defaultFont })}
                  fonts={fonts}
                  onChange={(f) => update({ ...a, [row.fontKey]: f })}
                />
                <span className="control-label">{t("字号")}</span>
                <div className="size-input">
                  <button className="icon-btn" title={t("小一号")} onClick={() => setSize(row, size - 1)}>
                    <Minus size={14} />
                  </button>
                  <input
                    type="number"
                    min={row.limits[0]}
                    max={row.limits[1]}
                    value={size}
                    onChange={(e) => setSize(row, Number(e.target.value))}
                  />
                  <button className="icon-btn" title={t("大一号")} onClick={() => setSize(row, size + 1)}>
                    <Plus size={14} />
                  </button>
                </div>
                <span className="control-label">{t("粗细")}</span>
                <span className="seg weight-seg">
                  {WEIGHTS.map((w) => (
                    <button
                      key={w.value}
                      className={weight === w.value ? "on" : ""}
                      onClick={() => update({ ...a, [row.weightKey]: w.value === DEFAULTS.weight ? null : w.value })}
                    >
                      {t(w.label)}
                    </button>
                  ))}
                </span>
              </div>
              <div
                className="font-preview"
                style={{
                  fontFamily: font ? `"${font}", ${row.mono ? "monospace" : "sans-serif"}` : row.mono ? "var(--font-code)" : "var(--font-ui)",
                  fontWeight: weight,
                  // 整页按界面字号缩放过,预览要除回去,才和实际看到的一样大
                  fontSize: `${size / ((a.uiSize ?? DEFAULTS.uiSize) / DEFAULTS.uiSize)}px`,
                }}
              >
                {SAMPLE}
              </div>
            </div>
          );
        })}
        <div className="setting-line">
          <div className="setting-label">
            <b>{t("终端字边")}</b>
            <span className="dim small">{t("彩色:ClearType,字锐、偏亮;灰度:和 JetBrains IDE 一样柔")}</span>
          </div>
          <span className="seg lang-seg">
            {([true, false] as const).map((gray) => (
              <button
                key={String(gray)}
                className={(a.termGrayscale !== false) === gray ? "on" : ""}
                onClick={() => update({ ...a, termGrayscale: gray ? null : false })}
              >
                {gray ? t("灰度") : t("彩色")}
              </button>
            ))}
          </span>
        </div>

        <h3 className="settings-section">{t("AI 接入(MCP)")}</h3>
        <div className="setting-line">
          <div className="setting-label">
            <b>{t("让 Claude Code 操作 Kelpad")}</b>
            <span className="dim small">
              {t("接上后 AI 能打开项目、开终端跑命令(比如在别的项目里另开一个 cc)、读终端屏幕;只能往它自己开的终端里输入。")}
            </span>
            <span className="dim small">
              {mcp === null
                ? t("读取中…")
                : mcp.url
                  ? t("服务地址 {url}", { url: mcp.url })
                  : t("没起来:{error}", { error: mcp.error ?? "" })}
            </span>
          </div>
          <button
            className="ghost-btn small"
            disabled={!mcp?.url}
            onClick={() => {
              if (!mcp?.url) return;
              const cmd = `claude mcp add --transport http --scope user kelpad ${mcp.url} --header "Authorization: Bearer ${mcp.token}"`;
              void copy(cmd);
            }}
          >
            <Copy size={13} /> {copied ? t("已复制,到终端里粘贴执行") : t("复制接入命令")}
          </button>
        </div>

        {/* 资源管理器右键菜单:只有 Windows 有 */}
        {IS_TAURI && !IS_MAC_APP && (
          <>
            <h3 className="settings-section">{t("其他")}</h3>
            <div className="setting-line">
              <div className="setting-label">
                <b>{t("右键菜单")}</b>
                <span className="dim small">{t("在资源管理器里右键文件夹,多一项「用 Kelpad 打开」;Windows 11 要先点「显示更多选项」")}</span>
              </div>
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={menuOn ?? false}
                  disabled={menuOn === null}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setContextMenu(on, t("用 Kelpad 打开"))
                      .then(() => setMenuOn(on))
                      .catch((err) => onError(t("右键菜单"), String(err)));
                  }}
                />
                <span>{t("加到资源管理器右键菜单")}</span>
              </label>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
