// 字体、字号、主题、语言:存在 settings.json 的 appearance,改了立刻生效。
// 界面字号用整页缩放(所有按钮、间距一起放大,不会挤);代码和终端的字号再除以缩放倍数,保持设的就是看到的
import { getCurrentWebview } from "@tauri-apps/api/webview";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import { setLanguage } from "./i18n";
import { applyTheme } from "./themes";
import { call, IS_TAURI } from "./ipc";

export type Appearance = {
  /** 界面语言,null 跟随系统 */
  language: string | null;
  /** 配色主题 id(lib/themes.ts),null 用默认 */
  theme: string | null;
  /** 打开文件的方式:popup 弹窗(默认,null 同)/ tabs 和终端同一排标签 */
  codeLayout: "popup" | "tabs" | null;
  uiFont: string | null;
  uiSize: number | null;
  codeFont: string | null;
  codeSize: number | null;
  termFont: string | null;
  termSize: number | null;
  /** 字重 100~900,null 常规(400) */
  uiWeight: number | null;
  codeWeight: number | null;
  termWeight: number | null;
  /** 终端字边:false 用 ClearType 彩色抗锯齿,null(默认)灰度 */
  termGrayscale: boolean | null;
};

export const DEFAULTS = { uiSize: 13, codeSize: 14, termSize: 14, weight: 400 };
/** 设置里能选的粗细。只装了常规和粗体两种的字体(大多数),500 显示成常规、600 显示成粗体 */
export const WEIGHTS = [
  { value: 400, label: "常规" },
  { value: 500, label: "中等" },
  { value: 600, label: "半粗" },
  { value: 700, label: "粗体" },
] as const;
export const LIMITS = { ui: [10, 22], code: [9, 32], term: [9, 32] } as const;

/** 首选字体后面接的兜底:中文落到雅黑 */
// 界面也默认 JetBrains Mono(和代码、终端一套),中文同样落到雅黑 / 苹方
const UI_STACK = `"JetBrains Mono", "JetBrains Mono Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei", "PingFang SC", sans-serif`;
// 代码和终端默认 JetBrains Mono:本机装了用本机的(静态字重、带像素对齐),没装用打包进来的可变字重版(OFL,只有拉丁等西文);
// 它不含中文,中文落到雅黑 / 苹方上。别换成自带中文的等宽字体当默认:那类字体的中文没做小字号像素对齐,13~16px 下发糊
const CODE_STACK = `"JetBrains Mono", "JetBrains Mono Variable", Consolas, "SF Mono", Menlo, "Microsoft YaHei", "PingFang SC", monospace`;

/** 打包进来的 JetBrains Mono 加载完再建终端:xterm 建的时候就量字宽,字体没到会按兜底字体量,字挤在一起或留空 */
export const webFontsReady = () =>
  Promise.all(
    ["400", "700", "italic 400", "italic 700"].map((w) => document.fonts.load(`${w} 16px "JetBrains Mono Variable"`)),
  ).catch(() => undefined);

export const EMPTY: Appearance = { language: null, theme: null, codeLayout: null, uiFont: null, uiSize: null, codeFont: null, codeSize: null, termFont: null, termSize: null, uiWeight: null, codeWeight: null, termWeight: null, termGrayscale: null };

const stack = (font: string | null, fallback: string) => (font?.trim() ? `"${font.trim().replace(/"/g, "")}", ${fallback}` : fallback);

let current: Appearance = EMPTY;

const zoomOf = (a: Appearance) => (a.uiSize ?? DEFAULTS.uiSize) / DEFAULTS.uiSize;

/**
 * 鼠标坐标、getBoundingClientRect 量出来的像素换成写样式用的像素。网页版的整页放大是 CSS zoom,样式里的像素会再乘一遍倍数,
 * 直接拿量出来的值去定位会偏;桌面版是 WebView 自己的缩放,两边一致,原样返回
 */
export const cssPx = (px: number) => (IS_TAURI ? px : px / zoomOf(current));

/** 终端用的字体、字号、粗细(xterm 用 Canvas 画字,读不了 CSS 变量,要直接给) */
export function terminalFont(): { family: string; size: number; weight: number; boldWeight: number; grayscale: boolean } {
  const weight = current.termWeight ?? DEFAULTS.weight;
  return {
    family: stack(current.termFont, CODE_STACK),
    // 桌面版整个 WebView 一起放大,除回去才是设的字号;网页版的终端用 --ui-zoom 抵消了放大(见 .terminal-xterm),不用除
    size: (current.termSize ?? DEFAULTS.termSize) / (IS_TAURI ? zoomOf(current) : 1),
    weight,
    // 程序要的粗体再粗三档,常规是 400 时就是 700
    boldWeight: Math.min(900, weight + 300),
    // 默认灰度:彩色(ClearType)的字边带红蓝,深色底上看着刺眼、偏亮
    grayscale: current.termGrayscale !== false,
  };
}

export const APPEARANCE_EVENT = "kelpad-appearance";

export function applyAppearance(a: Appearance) {
  current = a;
  setLanguage(a.language);
  applyTheme(a.theme);
  const zoom = zoomOf(a);
  const root = document.documentElement.style;
  root.setProperty("--font-ui", stack(a.uiFont, UI_STACK));
  root.setProperty("--font-code", stack(a.codeFont, CODE_STACK));
  root.setProperty("--code-size", `${(a.codeSize ?? DEFAULTS.codeSize) / zoom}px`);
  root.setProperty("--ui-weight", String(a.uiWeight ?? DEFAULTS.weight));
  root.setProperty("--code-weight", String(a.codeWeight ?? DEFAULTS.weight));
  // 网页版没有窗口缩放,用 CSS zoom 整页放大(效果一样)
  if (IS_TAURI) void getCurrentWebview().setZoom(zoom);
  else {
    root.setProperty("zoom", String(zoom));
    root.setProperty("--ui-zoom", String(zoom));
  }
  // 代码区、终端要重新量尺寸
  window.dispatchEvent(new Event(APPEARANCE_EVENT));
}

export const loadAppearance = () => call<Appearance>("get_appearance");
export const saveAppearance = (appearance: Appearance) => call<void>("save_appearance", { appearance });
export const listFonts = () => call<string[]>("list_fonts");
