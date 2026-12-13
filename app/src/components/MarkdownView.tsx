// Markdown 预览(README 之类):marked 转 HTML、DOMPurify 净化(文件里的脚本、事件属性一律去掉),
// 再把相对路径的图片换成本地文件地址;点链接:# 锚点在页内跳,http 用浏览器开,相对路径的文件在代码窗里开
import { useEffect, useMemo, useRef } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openUrl } from "../lib/git";
import { t } from "../lib/i18n";

type Props = { path: string; text: string; onOpenFile: (path: string) => void };

export const isMarkdown = (name: string) => /\.(md|markdown)$/i.test(name);

/** 相对路径按这个文件所在目录解析成绝对路径(认 ../ 和 ./,去掉 ?query 和 #锚点) */
function resolvePath(dir: string, rel: string): string {
  const clean = decodeURIComponent(rel.split(/[?#]/)[0]);
  const parts = clean.startsWith("/") ? [] : dir.split(/[\\/]/);
  for (const seg of clean.split(/[\\/]/)) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("\\");
}

/** 和 GitHub 一样的标题锚点:小写、去标点(保留字母数字、组合符号、空格、- _),空格换成 - */
const slug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

const ALERTS: Record<string, string> = { NOTE: "说明", TIP: "提示", IMPORTANT: "重要", WARNING: "警告", CAUTION: "小心" };

export function MarkdownView({ path, text, onOpenFile }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const dir = path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")));

  const html = useMemo(() => {
    const raw = marked.parse(text, { gfm: true, async: false });
    return DOMPurify.sanitize(raw, { ADD_ATTR: ["align", "target"] });
  }, [text]);

  // 渲染后的修整:本地图片、标题锚点、GitHub 的提示块(> [!NOTE])
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    root.querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src");
      if (src && !/^(https?:|data:|asset:)/i.test(src)) img.src = convertFileSrc(resolvePath(dir, src));
    });
    const seen = new Map<string, number>();
    root.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((h) => {
      const base = slug(h.textContent ?? "");
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      h.id = n ? `${base}-${n}` : base;
    });
    root.querySelectorAll("blockquote").forEach((q) => {
      const first = q.querySelector("p");
      const m = first?.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br>)?/i);
      if (!first || !m) return;
      const kind = m[1].toUpperCase();
      first.innerHTML = first.innerHTML.slice(m[0].length);
      q.classList.add("md-alert", `md-alert-${kind.toLowerCase()}`);
      const title = document.createElement("p");
      title.className = "md-alert-title";
      title.textContent = t(ALERTS[kind]);
      q.prepend(title);
    });
  }, [html, dir]);

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href) return;
    e.preventDefault();
    if (href.startsWith("#")) {
      box.current?.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`)?.scrollIntoView({ block: "start" });
      return;
    }
    if (/^https?:/i.test(href)) {
      void openUrl(href);
      return;
    }
    if (/^[a-z]+:/i.test(href)) return;
    onOpenFile(resolvePath(dir, href));
  };

  return <div ref={box} className="markdown-body" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
