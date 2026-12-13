// 按扩展名挑语法高亮。有 Lezer 正式语法的用正式的,没有的(Kotlin、Groovy、TOML、PowerShell……)用 legacy-modes
import type { Extension } from "@codemirror/state";
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import { css } from "@codemirror/lang-css";
import { go } from "@codemirror/lang-go";
import { html } from "@codemirror/lang-html";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import { c, cpp, csharp, kotlin, scala } from "@codemirror/legacy-modes/mode/clike";
import { groovy } from "@codemirror/legacy-modes/mode/groovy";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { lua } from "@codemirror/legacy-modes/mode/lua";

type Lang = { name: string; load: () => Extension };

const legacy = (name: string, parser: StreamParser<unknown>): Lang => ({
  name,
  load: () => StreamLanguage.define(parser),
});

const LANGS: Record<string, Lang> = {
  kt: legacy("Kotlin", kotlin),
  kts: legacy("Kotlin", kotlin),
  java: { name: "Java", load: () => java() },
  scala: legacy("Scala", scala),
  gradle: legacy("Groovy", groovy),
  groovy: legacy("Groovy", groovy),
  js: { name: "JavaScript", load: () => javascript({ jsx: true }) },
  jsx: { name: "JavaScript", load: () => javascript({ jsx: true }) },
  mjs: { name: "JavaScript", load: () => javascript() },
  cjs: { name: "JavaScript", load: () => javascript() },
  ts: { name: "TypeScript", load: () => javascript({ typescript: true }) },
  mts: { name: "TypeScript", load: () => javascript({ typescript: true }) },
  cts: { name: "TypeScript", load: () => javascript({ typescript: true }) },
  tsx: { name: "TypeScript", load: () => javascript({ typescript: true, jsx: true }) },
  json: { name: "JSON", load: () => json() },
  jsonc: { name: "JSON", load: () => json() },
  md: { name: "Markdown", load: () => markdown() },
  markdown: { name: "Markdown", load: () => markdown() },
  py: { name: "Python", load: () => python() },
  rs: { name: "Rust", load: () => rust() },
  go: { name: "Go", load: () => go() },
  html: { name: "HTML", load: () => html() },
  htm: { name: "HTML", load: () => html() },
  vue: { name: "HTML", load: () => html() },
  css: { name: "CSS", load: () => css() },
  scss: { name: "CSS", load: () => css() },
  less: { name: "CSS", load: () => css() },
  xml: { name: "XML", load: () => xml() },
  svg: { name: "XML", load: () => xml() },
  yml: { name: "YAML", load: () => yaml() },
  yaml: { name: "YAML", load: () => yaml() },
  sql: { name: "SQL", load: () => sql() },
  toml: legacy("TOML", toml),
  sh: legacy("Shell", shell),
  bash: legacy("Shell", shell),
  ps1: legacy("PowerShell", powerShell),
  psm1: legacy("PowerShell", powerShell),
  properties: legacy("Properties", properties),
  ini: legacy("Properties", properties),
  cfg: legacy("Properties", properties),
  diff: legacy("Diff", diff),
  patch: legacy("Diff", diff),
  lua: legacy("Lua", lua),
  c: legacy("C", c),
  h: legacy("C", c),
  cpp: legacy("C++", cpp),
  cc: legacy("C++", cpp),
  hpp: legacy("C++", cpp),
  cs: legacy("C#", csharp),
};

/** 没有扩展名、靠文件名认的 */
const BY_NAME: Record<string, Lang> = {
  dockerfile: legacy("Dockerfile", dockerFile),
  ".gitignore": legacy("Properties", properties),
  ".gitattributes": legacy("Properties", properties),
  ".env": legacy("Properties", properties),
};

export function languageFor(fileName: string): Lang | null {
  const lower = fileName.toLowerCase();
  if (BY_NAME[lower]) return BY_NAME[lower];
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return null;
  return LANGS[lower.slice(dot + 1)] ?? null;
}
