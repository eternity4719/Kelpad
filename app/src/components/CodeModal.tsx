// 看代码的弹窗:点目录树里的文件、Ctrl+P、搜索结果、问题列表都开它。顶上一排标签可以同时开几个文件;
// Esc 关掉只是藏起来,编辑器留着(文件一直挂在语言服务上,报错计数不清零;再打开时滚动位置还在)
import { X } from "lucide-react";
import { baseName, relativePath } from "../lib/api";
import { pathKey, type LspDiagnostic } from "../lib/lsp";
import { CodeView, type FileInfo, type Jump } from "./CodeView";
import { Modal } from "./Modal";
import { t } from "../lib/i18n";

type Props = {
  open: boolean;
  root: string;
  openFiles: string[];
  activeFile: string | null;
  diagnostics: Map<string, LspDiagnostic[]>;
  jump: { path: string; jump: Jump } | null;
  lspEpoch: number;
  onActivate: (path: string) => void;
  onCloseFile: (path: string) => void;
  onHide: () => void;
  onInfo: (info: FileInfo | null) => void;
};

function errorCount(diags: LspDiagnostic[] | undefined) {
  return diags?.filter((d) => d.severity === 1).length ?? 0;
}

export function CodeModal(p: Props) {
  if (p.openFiles.length === 0) return null;

  const tabs = (
    <div className="tabs modal-tabs">
      {p.openFiles.map((path) => {
        const errors = errorCount(p.diagnostics.get(pathKey(path)));
        return (
          <div
            key={path}
            className={`tab${path === p.activeFile ? " active" : ""}${errors ? " has-errors" : ""}`}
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

  const actions = p.activeFile && <span className="dim small code-path">{relativePath(p.root, p.activeFile)}</span>;

  return (
    <Modal title={tabs} actions={actions} onClose={p.onHide} hidden={!p.open}>
      <div className="editor-body">
        {p.openFiles.map((path) => (
          <CodeView
            key={path}
            root={p.root}
            path={path}
            name={baseName(path)}
            visible={p.open && path === p.activeFile}
            diagnostics={p.diagnostics.get(pathKey(path))}
            jump={p.jump?.path === path ? p.jump.jump : undefined}
            lspEpoch={p.lspEpoch}
            onInfo={p.onInfo}
          />
        ))}
      </div>
    </Modal>
  );
}
