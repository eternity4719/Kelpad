// 配色主题。每个主题只给一组基础色板,界面(CSS 变量)、代码高亮、终端(xterm 的 16 色)、diff 的颜色都从它推出来;
// 个别主题的高亮习惯和 One Dark 那套不一样(Ayu 关键字是橙色),用 syntax 覆盖。
// 色值取自各主题公开的调色板。settings.json 的 themes 里还能自己加(见 customTheme)。切主题 = 改一遍 :root 上的变量 + 发事件让终端换色,不用重建编辑器
import type { ITheme } from "@xterm/xterm";
import { call } from "./ipc";

type Palette = {
  dark: boolean;
  bg: string;
  /** 侧栏、标签栏 */
  side: string;
  hover: string;
  active: string;
  /** 弹窗、提示框、下拉 */
  elev: string;
  border: string;
  fg: string;
  dim: string;
  faint: string;
  strong: string;
  accent: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  orange: string;
  comment: string;
  selection: string;
};

type Syntax = {
  keyword: string;
  string: string;
  number: string;
  comment: string;
  func: string;
  type: string;
  prop: string;
  tag: string;
  attr: string;
  op: string;
  constant: string;
  meta: string;
};

export type Theme = { id: string; name: string; dark: boolean; palette: Palette; syntax?: Partial<Syntax> };

/** JetBrains IDE 新界面的 Dark 和 Islands Dark 用同一套代码高亮和彩色(编辑器配色 expUI_darkScheme.xml / IslandSchemeDark.xml) */
const JB_COLORS = {
  red: "#f57e84", green: "#6aab73", yellow: "#d5b778", blue: "#56a8f5", magenta: "#c77dbb", cyan: "#2aacb8", orange: "#cf8e6d",
  comment: "#7a7e85", selection: "#214283",
};
const JB_SYNTAX: Partial<Syntax> = {
  keyword: "#cf8e6d", string: "#6aab73", number: "#2aacb8", func: "#56a8f5", type: "#bcbec4", prop: "#c77dbb",
  tag: "#d5b778", attr: "#bababa", op: "#bcbec4", constant: "#c77dbb", meta: "#b3ae60",
};

export const THEMES: Theme[] = [
  {
    id: "kelpad-dark",
    name: "Kelpad Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#16181d", side: "#1b1e24", hover: "#252932", active: "#2a2f3a", elev: "#22262e", border: "#2a2e37",
      fg: "#d4d8e0", dim: "#8a92a3", faint: "#5a6070", strong: "#f0f2f5", accent: "#34d399",
      red: "#f07178", green: "#a5d6a7", yellow: "#ffcb6b", blue: "#7cc7ff", magenta: "#c792ea", cyan: "#5eead4", orange: "#f2a46b",
      comment: "#6b7382", selection: "#2b4a45",
    },
    syntax: { prop: "#e6b673", attr: "#c3a6ff", op: "#89ddff", constant: "#ff9d7a", meta: "#82aaff" },
  },
  {
    // JetBrains IDE 新界面的默认深色(界面 expUI_dark.theme.json 的 Gray1~12:编辑器 Gray1、工具窗口 Gray2、边框 Gray1)
    id: "jetbrains-dark",
    name: "Dark (JetBrains)",
    dark: true,
    palette: {
      dark: true,
      bg: "#1e1f22", side: "#2b2d30", hover: "#393b40", active: "#43454a", elev: "#2b2d30", border: "#1e1f22",
      fg: "#bcbec4", dim: "#9da0a8", faint: "#6f737a", strong: "#dfe1e5", accent: "#548af7",
      ...JB_COLORS,
    },
    syntax: JB_SYNTAX,
  },
  {
    // JetBrains IDE 2025.3 起的新默认主题(界面 ManyIslandsDark.theme.json + 编辑器 IslandSchemeDark.xml 里的色值)
    id: "islands-dark",
    name: "Islands Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#191a1c", side: "#212326", hover: "#26282c", active: "#33353b", elev: "#26282c", border: "#2b2d30",
      fg: "#bcbec4", dim: "#8b8e94", faint: "#73767c", strong: "#dfe1e5", accent: "#548af7",
      ...JB_COLORS,
    },
    syntax: JB_SYNTAX,
  },
  {
    id: "one-dark",
    name: "One Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#282c34", side: "#21252b", hover: "#2c313a", active: "#3a3f4b", elev: "#2f343e", border: "#181a1f",
      fg: "#abb2bf", dim: "#7f848e", faint: "#5c6370", strong: "#e6e6e6", accent: "#74ade8",
      red: "#e06c75", green: "#98c379", yellow: "#e5c07b", blue: "#61afef", magenta: "#c678dd", cyan: "#56b6c2", orange: "#d19a66",
      comment: "#7f848e", selection: "#3e4451",
    },
  },
  {
    id: "one-light",
    name: "One Light",
    dark: false,
    palette: {
      dark: false,
      bg: "#fafafa", side: "#ebebec", hover: "#e2e2e4", active: "#d8d8db", elev: "#ffffff", border: "#d4d4d6",
      fg: "#383a42", dim: "#696c77", faint: "#a0a1a7", strong: "#090a0b", accent: "#4078f2",
      red: "#e45649", green: "#50a14f", yellow: "#c18401", blue: "#4078f2", magenta: "#a626a4", cyan: "#0184bc", orange: "#986801",
      comment: "#a0a1a7", selection: "#d3dcf3",
    },
  },
  {
    id: "ayu-dark",
    name: "Ayu Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#0d1017", side: "#0b0e14", hover: "#151a23", active: "#1c2230", elev: "#11151c", border: "#1b1f29",
      fg: "#bfbdb6", dim: "#6c7380", faint: "#4d5361", strong: "#e6e1cf", accent: "#e6b450",
      red: "#f07178", green: "#aad94c", yellow: "#ffb454", blue: "#59c2ff", magenta: "#d2a6ff", cyan: "#95e6cb", orange: "#ff8f40",
      comment: "#5c6773", selection: "#273747",
    },
    syntax: { keyword: "#ff8f40", func: "#ffb454", type: "#59c2ff", tag: "#39bae6", constant: "#d2a6ff", op: "#f29668", prop: "#bfbdb6" },
  },
  {
    id: "ayu-light",
    name: "Ayu Light",
    dark: false,
    palette: {
      dark: false,
      bg: "#fcfcfc", side: "#f3f4f5", hover: "#e9ebed", active: "#dfe2e6", elev: "#ffffff", border: "#e1e4e8",
      fg: "#5c6166", dim: "#8a9199", faint: "#adaeb1", strong: "#1f2328", accent: "#f2a03d",
      red: "#f07171", green: "#86b300", yellow: "#f2ae49", blue: "#399ee6", magenta: "#a37acc", cyan: "#4cbf99", orange: "#fa8d3e",
      comment: "#adaeb1", selection: "#d1e4f4",
    },
    syntax: { keyword: "#fa8d3e", func: "#f2ae49", type: "#399ee6", tag: "#55b4d4", constant: "#a37acc", op: "#ed9366", prop: "#5c6166" },
  },
  {
    id: "gruvbox-dark",
    name: "Gruvbox Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#282828", side: "#1d2021", hover: "#32302f", active: "#3c3836", elev: "#32302f", border: "#3c3836",
      fg: "#ebdbb2", dim: "#a89984", faint: "#7c6f64", strong: "#fbf1c7", accent: "#fabd2f",
      red: "#fb4934", green: "#b8bb26", yellow: "#fabd2f", blue: "#83a598", magenta: "#d3869b", cyan: "#8ec07c", orange: "#fe8019",
      comment: "#928374", selection: "#504945",
    },
    syntax: { keyword: "#fb4934", func: "#b8bb26", type: "#fabd2f", string: "#b8bb26", prop: "#83a598", constant: "#d3869b" },
  },
  {
    id: "gruvbox-light",
    name: "Gruvbox Light",
    dark: false,
    palette: {
      dark: false,
      bg: "#fbf1c7", side: "#f2e5bc", hover: "#ebdbb2", active: "#d5c4a1", elev: "#f9f5d7", border: "#d5c4a1",
      fg: "#3c3836", dim: "#7c6f64", faint: "#a89984", strong: "#282828", accent: "#076678",
      red: "#9d0006", green: "#79740e", yellow: "#b57614", blue: "#076678", magenta: "#8f3f71", cyan: "#427b58", orange: "#af3a03",
      comment: "#928374", selection: "#ebdbb2",
    },
    syntax: { keyword: "#9d0006", func: "#79740e", type: "#b57614", string: "#79740e", prop: "#076678", constant: "#8f3f71" },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    dark: true,
    palette: {
      dark: true,
      bg: "#002b36", side: "#00252e", hover: "#073642", active: "#0b4352", elev: "#073642", border: "#0a3a46",
      fg: "#93a1a1", dim: "#657b83", faint: "#586e75", strong: "#eee8d5", accent: "#268bd2",
      red: "#dc322f", green: "#859900", yellow: "#b58900", blue: "#268bd2", magenta: "#d33682", cyan: "#2aa198", orange: "#cb4b16",
      comment: "#586e75", selection: "#0d4a5a",
    },
    syntax: { keyword: "#859900", string: "#2aa198", func: "#268bd2", type: "#b58900", prop: "#93a1a1", constant: "#cb4b16", tag: "#268bd2", attr: "#93a1a1" },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    dark: false,
    palette: {
      dark: false,
      bg: "#fdf6e3", side: "#eee8d5", hover: "#e8e1cc", active: "#ddd6c1", elev: "#fffbee", border: "#ddd6c1",
      fg: "#586e75", dim: "#839496", faint: "#93a1a1", strong: "#002b36", accent: "#268bd2",
      red: "#dc322f", green: "#859900", yellow: "#b58900", blue: "#268bd2", magenta: "#d33682", cyan: "#2aa198", orange: "#cb4b16",
      comment: "#93a1a1", selection: "#e3dcc6",
    },
    syntax: { keyword: "#859900", string: "#2aa198", func: "#268bd2", type: "#b58900", prop: "#586e75", constant: "#cb4b16", tag: "#268bd2", attr: "#586e75" },
  },
  {
    id: "rose-pine",
    name: "Rosé Pine",
    dark: true,
    palette: {
      dark: true,
      bg: "#191724", side: "#1f1d2e", hover: "#26233a", active: "#2f2b45", elev: "#1f1d2e", border: "#26233a",
      fg: "#e0def4", dim: "#908caa", faint: "#6e6a86", strong: "#ffffff", accent: "#c4a7e7",
      red: "#eb6f92", green: "#31748f", yellow: "#f6c177", blue: "#9ccfd8", magenta: "#c4a7e7", cyan: "#ebbcba", orange: "#f6c177",
      comment: "#6e6a86", selection: "#403d52",
    },
    syntax: { keyword: "#31748f", string: "#f6c177", func: "#ebbcba", type: "#9ccfd8", prop: "#c4a7e7", tag: "#9ccfd8", constant: "#ebbcba", op: "#908caa", number: "#ebbcba" },
  },
  {
    id: "rose-pine-dawn",
    name: "Rosé Pine Dawn",
    dark: false,
    palette: {
      dark: false,
      bg: "#faf4ed", side: "#f2e9e1", hover: "#f4ede8", active: "#dfdad9", elev: "#fffaf3", border: "#dfdad9",
      fg: "#575279", dim: "#797593", faint: "#9893a5", strong: "#26233a", accent: "#907aa9",
      red: "#b4637a", green: "#286983", yellow: "#ea9d34", blue: "#56949f", magenta: "#907aa9", cyan: "#d7827e", orange: "#ea9d34",
      comment: "#9893a5", selection: "#dfdad9",
    },
    syntax: { keyword: "#286983", string: "#ea9d34", func: "#d7827e", type: "#56949f", prop: "#907aa9", tag: "#56949f", constant: "#d7827e", op: "#797593", number: "#d7827e" },
  },
];

export const DEFAULT_THEME = "kelpad-dark";

/** settings.json 的 themes 里自己加的,排在自带的后面 */
let custom: Theme[] = [];

export const allThemes = () => [...THEMES, ...custom];

export const themeById = (id: string | null | undefined) => allThemes().find((t) => t.id === id) ?? THEMES[0];

const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/** 只留写对了的颜色(#rrggbb),写错的键当没写,用底子的 */
function colors<T extends object>(raw: unknown, keys: readonly string[]): Partial<T> {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  return Object.fromEntries(keys.filter((k) => isColor(src[k])).map((k) => [k, src[k]])) as Partial<T>;
}

const PALETTE_KEYS = ["bg", "side", "hover", "active", "elev", "border", "fg", "dim", "faint", "strong", "accent",
  "red", "green", "yellow", "blue", "magenta", "cyan", "orange", "comment", "selection"] as const;
const SYNTAX_KEYS = ["keyword", "string", "number", "comment", "func", "type", "prop", "tag", "attr", "op", "constant", "meta"] as const;

/**
 * settings.json 里的一条自定义主题:
 * { "id": "my-theme", "name": "我的主题", "base": "islands-dark", "palette": { "accent": "#ff9900" }, "syntax": { "keyword": "#cc7832" } }
 * 以 base(自带或前面定义的主题,不写就是 Kelpad Dark)为底,palette / syntax 里写了哪个颜色换哪个;没有 id 的跳过
 */
function customTheme(raw: unknown, known: Theme[]): Theme | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id.trim()) return null;
  const base = known.find((t) => t.id === r.base) ?? THEMES[0];
  const dark = typeof r.dark === "boolean" ? r.dark : base.dark;
  return {
    id: r.id,
    name: typeof r.name === "string" && r.name.trim() ? r.name : r.id,
    dark,
    palette: { ...base.palette, ...colors<Palette>(r.palette, PALETTE_KEYS), dark },
    syntax: { ...base.syntax, ...colors<Syntax>(r.syntax, SYNTAX_KEYS) },
  };
}

/** 从 settings.json 重读自定义主题(启动时、打开主题选择时),id 和自带的重名就跳过 */
export async function loadCustomThemes() {
  const raw = await call<unknown>("custom_themes").catch(() => null);
  const list: Theme[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const known = [...THEMES, ...list];
    const th = customTheme(item, known);
    if (th && !known.some((k) => k.id === th.id)) list.push(th);
  }
  custom = list;
}

const mix = (color: string, pct: number, base = "transparent") => `color-mix(in srgb, ${color} ${pct}%, ${base})`;

/** 颜色够亮就配深色字,否则配白字(按钮上的字、项目头像) */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? "#101216" : "#ffffff";
}

function syntaxOf(t: Theme): Syntax {
  const p = t.palette;
  return {
    keyword: p.magenta,
    string: p.green,
    number: p.orange,
    comment: p.comment,
    func: p.blue,
    type: p.yellow,
    prop: p.red,
    tag: p.red,
    attr: p.orange,
    op: p.cyan,
    constant: p.orange,
    meta: p.blue,
    ...t.syntax,
  };
}

/** 主题 → :root 上的 CSS 变量 */
function cssVars(t: Theme): Record<string, string> {
  const p = t.palette;
  const s = syntaxOf(t);
  return {
    "--bg": p.bg,
    "--bg-side": p.side,
    "--bg-tabs": p.side,
    "--bg-hover": p.hover,
    "--bg-active": p.active,
    "--bg-elev": p.elev,
    "--bg-code": p.dark ? mix(p.side, 70, p.bg) : p.side,
    "--border": p.border,
    "--border-strong": p.dark ? mix(p.fg, 16, p.elev) : mix(p.fg, 20, p.elev),
    "--text": p.fg,
    "--text-dim": p.dim,
    "--text-faint": p.faint,
    "--text-strong": p.strong,
    "--accent": p.accent,
    "--accent-soft": mix(p.accent, 15),
    "--accent-fg": textOn(p.accent),
    "--danger": p.red,
    "--danger-strong": mix(p.red, 80, "#000"),
    "--warning": p.yellow,
    "--success": p.green,
    "--info": p.blue,
    "--link": p.blue,
    "--git-modified": p.yellow,
    "--scrollbar": p.dark ? mix(p.fg, 18) : mix(p.fg, 22),
    "--scrollbar-hover": p.dark ? mix(p.fg, 30) : mix(p.fg, 36),
    "--shadow": p.dark ? "rgba(0, 0, 0, 0.5)" : "rgba(0, 0, 0, 0.16)",
    "--backdrop": p.dark ? "rgba(5, 7, 10, 0.55)" : "rgba(30, 30, 40, 0.28)",
    "--diff-del-word": mix(p.red, p.dark ? 35 : 25),
    "--diff-add-word": mix(p.green, p.dark ? 35 : 25),
    "--diff-del-text": p.dark ? mix(p.red, 20, "#fff") : p.strong,
    "--diff-add-text": p.dark ? mix(p.green, 20, "#fff") : p.strong,
    "--syn-keyword": s.keyword,
    "--syn-string": s.string,
    "--syn-number": s.number,
    "--syn-comment": s.comment,
    "--syn-func": s.func,
    "--syn-type": s.type,
    "--syn-prop": s.prop,
    "--syn-tag": s.tag,
    "--syn-attr": s.attr,
    "--syn-op": s.op,
    "--syn-constant": s.constant,
    "--syn-meta": s.meta,
    // 提交历史的分支线:主线用主题色,其余按色板轮
    ...Object.fromEntries([p.accent, p.blue, p.magenta, p.yellow, p.cyan, p.orange, p.red, p.green].map((c, i) => [`--lane-${i}`, c])),
    "--editor-cursor": p.accent,
    "--editor-selection": p.selection,
    "--editor-active-line": p.dark ? mix(p.fg, 4) : mix(p.fg, 5),
    "--editor-gutter": p.faint,
    "--editor-gutter-active": p.dim,
    "--editor-search": mix(p.yellow, 28),
    "--editor-search-border": mix(p.yellow, 55),
    "--editor-search-current": mix(p.yellow, 48),
    "--editor-selection-match": mix(p.blue, 18),
    "--editor-bracket": mix(p.accent, 18),
    "--editor-bracket-border": mix(p.accent, 45),
  };
}

/** xterm 画字用 Canvas,读不了 CSS 变量,要直接给色值 */
export function terminalTheme(t: Theme): ITheme {
  const p = t.palette;
  return {
    background: p.bg,
    foreground: p.fg,
    cursor: p.accent,
    cursorAccent: p.bg,
    selectionBackground: p.selection,
    black: p.dark ? p.active : p.fg,
    red: p.red,
    green: p.green,
    yellow: p.yellow,
    blue: p.blue,
    magenta: p.magenta,
    cyan: p.cyan,
    white: p.dark ? p.fg : p.active,
    brightBlack: p.dark ? p.comment : p.dim,
    brightRed: p.red,
    brightGreen: p.green,
    brightYellow: p.yellow,
    brightBlue: p.blue,
    brightMagenta: p.magenta,
    brightCyan: p.cyan,
    brightWhite: p.dark ? p.strong : p.faint,
  };
}

/** 终端里 Ctrl+F 搜索的高亮色 */
export function terminalSearchColors(t: Theme) {
  const y = t.palette.yellow;
  return {
    matchBackground: t.palette.dark ? "#4a3f1c" : "#f5e3a8",
    matchBorder: y,
    matchOverviewRuler: y,
    activeMatchBackground: t.palette.dark ? "#8a6d1f" : "#eccb63",
    activeMatchBorder: y,
    activeMatchColorOverviewRuler: y,
  };
}

export const THEME_EVENT = "kelpad-theme";

let currentTheme: Theme = THEMES[0];
export const getTheme = () => currentTheme;

const CACHE_KEY = "kelpad-theme";

/** 换主题:改 :root 的变量,通知终端换色。预览(上下键挑的时候)也走这里 */
export function applyTheme(id: string | null | undefined) {
  const t = themeById(id);
  currentTheme = t;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(cssVars(t))) root.style.setProperty(k, v);
  root.style.setProperty("color-scheme", t.dark ? "dark" : "light");
  root.dataset.theme = t.dark ? "dark" : "light";
  // 记一份在本地,下次启动先按它上色,不用等读完设置(浅色主题不会先闪一下深色)
  try {
    localStorage.setItem(CACHE_KEY, t.id);
  } catch {
    // 存不了就算了,只是启动时可能闪一下
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** 启动时最先调:按上次的主题上色 */
export function applyCachedTheme() {
  let id: string | null = null;
  try {
    id = localStorage.getItem(CACHE_KEY);
  } catch {
    // 读不了就用默认
  }
  applyTheme(id);
}
