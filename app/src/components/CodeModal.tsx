// 看代码的弹窗:点目录树里的文件、Ctrl+P、搜索结果、问题列表都开它。顶上一排标签可以同时开几个文件;
// Esc 关掉只是藏起来,编辑器留着(文件一直挂在语言服务上,报错计数不清零;再打开时滚动位置还在)。
// Markdown、HTML 文件默认显示预览,右上角切源码
import { useEffect, useState } from "react";
import { Code2, Eye, X } from "lucide-react";
import { baseName, relativePath } from "../lib/api";
import { pathKey, type LspDiagnostic } from "../lib/lsp";
import { CodeView, type FileInfo, type Jump } from "./CodeView";
import { isMarkdown } from "./MarkdownView";
import { isHtml } from "./HtmlView";

/** 有预览的文件:Markdown 渲染、HTML 当网页打开 */
const hasPreview = (path: string) => isMarkdown(path) || isHtml(path);
import { ImageView, isImage } from "./ImageView";
import { Modal } from "./Modal";
import { t } from "../lib/i18n";

type Props = {
  open: boolean;
  /** 嵌在中间区域(设置里「和终端同一排标签」):不弹窗,文件标签由终端那排标签显示,这里只画代码和顶上一条工具栏 */
  inline?: boolean;
  root: string;
  openFiles: string[];
  activeFile: string | null;
  diagnostics: Map<string, LspDiagnostic[]>;
  jump: { path: string; jump: Jump } | null;
  lspEpoch: number;
  onActivate: (path: string) => void;
  onCloseFile: (path: string) => void;
  onOpenFile: (path: string) => void;
  /** 跳转定义:打开文件并跳到那一行 */
  onOpenAt: (path: string, line: number, col: number) => void;
  onHide: () => void;
  onInfo: (info: FileInfo | null) => void;
};

export function errorCount(diags: LspDiagnostic[] | undefined) {
  return diags?.filter((d) => d.severity === 1).length ?? 0;
}

export function CodeModal(p: Props) {
  /** 切到源码看的 Markdown / HTML 文件(没在这里的显示预览) */
  const [source, setSource] = useState<Set<string>>(new Set());

  // 搜索结果、问题列表要跳到某一行:预览里没有行,先切回源码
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
    <div className="tabs modal-tabs">
      {p.openFiles.map((path) => {
        const errors = errorCount(p.diagnostics.get(pathKey(path)));
        return (
          <div
            key={path}
            className={`tab${path === active ? " active" : ""}${errors ? " has-errors" : ""}`}
            title={relativePath(p.root, path)}
            onClick={() => p.onActivate(path)}
            onAuxClick={(e) => e.button === 1 && p.onCloseFile(path)}
          >
            <span className="tab-name">{baseName(path)}</span>
            {errors > 0 && <span className="tab-errors">{errors}</span>}
            <button
              className="tab-close"
              title={t("关闭这个文件 (Ctrl+W)")}
              onClick={(e) => {
                e.stopPropagation();
                p.onCloseFile(path);
              }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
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
        {p.openFiles.map((path) =>
          isImage(path) ? (
            <ImageView key={path} path={path} visible={p.open && path === active} onInfo={p.onInfo} />
          ) : (
          <CodeView
            key={path}
            root={p.root}
            path={path}
            name={baseName(path)}
            visible={p.open && path === active}
            diagnostics={p.diagnostics.get(pathKey(path))}
            jump={p.jump?.path === path ? p.jump.jump : undefined}
            lspEpoch={p.lspEpoch}
            preview={previewing(path)}
            onOpenFile={p.onOpenFile}
            onOpenAt={p.onOpenAt}
            onInfo={p.onInfo}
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
