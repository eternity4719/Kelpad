// 看代码的弹窗:点目录树里的文件、Ctrl+P、搜索结果都开它。顶上一排标签可以同时开几个文件;
// Esc 关掉只是藏起来,编辑器留着(再打开时滚动位置还在)。
// Markdown、HTML 文件默认显示预览,右上角切源码
import { useEffect, useState } from "react";
import { Code2, Eye } from "lucide-react";
import { baseName, relativePath } from "../lib/api";
import type { CodeNav } from "../lib/symbols";
import { CodeView, type FileInfo, type Jump } from "./CodeView";
import { isMarkdown } from "./MarkdownView";
import { isHtml } from "./HtmlView";

/** 有预览的文件:Markdown 渲染、HTML 当网页打开 */
const hasPreview = (path: string) => isMarkdown(path) || isHtml(path);
import { ImageView, isImage } from "./ImageView";
import { Modal } from "./Modal";
import { FileTabItem } from "./TerminalPane";
import { t } from "../lib/i18n";
import { useDragSort, useTabBar } from "../hooks/ui";

type Props = {
  open: boolean;
  /** 嵌在中间区域(设置里「和终端同一排标签」):不弹窗,文件标签由终端那排标签显示,这里只画代码和顶上一条工具栏 */
  inline?: boolean;
  root: string;
  openFiles: string[];
  activeFile: string | null;
  jump: { path: string; jump: Jump } | null;
  onActivate: (path: string) => void;
  onCloseFile: (path: string) => void;
  /** 拖动标签换位置 */
  onMoveFile: (from: number, to: number) => void;
  onOpenFile: (path: string) => void;
  onHide: () => void;
  onInfo: (info: FileInfo | null) => void;
  nav: CodeNav;
};

export function CodeModal(p: Props) {
  /** 切到源码看的 Markdown / HTML 文件(没在这里的显示预览) */
  const [source, setSource] = useState<Set<string>>(new Set());
  const sort = useDragSort("x", p.onMoveFile);
  // 藏着的时候滚不了,打开那一下也要滚一次
  const bar = useTabBar(p.open ? p.activeFile : null);

  // 搜索结果要跳到某一行:预览里没有行,先切回源码
  useEffect(() => {
    const path = p.jump?.path;
    if (!path || !hasPreview(path)) return;
    setSource((s) => new Set(s).add(path));
  }, [p.jump?.jump.nonce]);

  if (p.openFiles.length === 0) return null;

  const active = p.activeFile;
  const activeHasPreview = !!active && hasPreview(active);
  const previewing = (path: string) => hasPreview(path) && !source.has(path);

  const toggle = () => {
    if (!active) return;
    setSource((s) => {
      const next = new Set(s);
      if (next.has(active)) next.delete(active);
      else next.add(active);
      return next;
    });
  };

  const tabs = (
    <div className="tabs modal-tabs" {...bar}>
      <div className="tab-group" ref={sort.list}>
        {p.openFiles.map((path, i) => (
          <FileTabItem
            key={path}
            name={baseName(path)}
            title={relativePath(p.root, path)}
            active={path === active}
            sort={sort}
            index={i}
            onShow={() => p.onActivate(path)}
            onClose={() => p.onCloseFile(path)}
          />
        ))}
      </div>
    </div>
  );

  const actions = active && (
    <>
      {activeHasPreview && (
        <button className="ghost-btn small" onClick={toggle}>
          {previewing(active) ? (
            <>
              <Code2 size={14} /> {t("源码")}
            </>
          ) : (
            <>
              <Eye size={14} /> {t("预览")}
            </>
          )}
        </button>
      )}
      <span className="dim small code-path">{relativePath(p.root, active)}</span>
    </>
  );

  const body = (
      <div className="editor-body">
        {/* 按路径固定顺序挂,拖标签换位置时编辑器不在页面里挪(HTML 预览的 iframe 一挪就重新加载) */}
        {[...p.openFiles].sort().map((path) =>
          isImage(path) ? (
            <ImageView key={path} path={path} visible={p.open && path === active} onInfo={p.onInfo} />
          ) : (
          <CodeView
            key={path}
            root={p.root}
            path={path}
            name={baseName(path)}
            visible={p.open && path === active}
            jump={p.jump?.path === path ? p.jump.jump : undefined}
            preview={previewing(path)}
            onOpenFile={p.onOpenFile}
            onInfo={p.onInfo}
            nav={p.nav}
          />
          ),
        )}
      </div>
  );

  if (p.inline) {
    return (
      <div className="code-inline" style={{ display: p.open ? "flex" : "none" }}>
        <div className="code-inline-bar">{actions}</div>
        {body}
      </div>
    );
  }

  return (
    <Modal title={tabs} actions={actions} onClose={p.onHide} hidden={!p.open}>
      {body}
    </Modal>
  );
}
