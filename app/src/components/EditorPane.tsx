// 中间上半:打开的文件标签页 + 代码查看。每个标签各自留着编辑器,切回来滚动位置还在
import { X } from "lucide-react";
import { baseName, relativePath } from "../lib/api";
import { pathKey, type LspDiagnostic } from "../lib/lsp";
import { CodeView, type FileInfo, type Jump } from "./CodeView";
import { Logo } from "./Logo";

type Props = {
  root: string;
  openFiles: string[];
  activeFile: string | null;
  diagnostics: Map<string, LspDiagnostic[]>;
  jump: { path: string; jump: Jump } | null;
  lspEpoch: number;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onInfo: (info: FileInfo | null) => void;
};

function errorCount(diags: LspDiagnostic[] | undefined) {
  return diags?.filter((d) => d.severity === 1).length ?? 0;
}

export function EditorPane({ root, openFiles, activeFile, diagnostics, jump, lspEpoch, onActivate, onClose, onInfo }: Props) {
  if (openFiles.length === 0) {
    return (
      <div className="editor-pane">
        <div className="editor-empty">
          <Logo size={72} muted />
          <p>在左边目录树里点一个文件来查看</p>
          <ul className="hints">
            <li><kbd>Ctrl</kbd> + <kbd>P</kbd> 按文件名快速打开</li>
            <li><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> 全项目搜索</li>
            <li><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> 打开 / 收起 Git 面板</li>
            <li><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> 新开终端</li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-pane">
      <div className="tabs">
        {openFiles.map((path) => {
          const errors = errorCount(diagnostics.get(pathKey(path)));
          return (
            <div
              key={path}
              className={`tab${path === activeFile ? " active" : ""}${errors ? " has-errors" : ""}`}
              title={relativePath(root, path)}
              onClick={() => onActivate(path)}
              onAuxClick={(e) => e.button === 1 && onClose(path)}
            >
              <span className="tab-name">{baseName(path)}</span>
              {errors > 0 && <span className="tab-errors">{errors}</span>}
              <button
                className="tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(path);
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="editor-body">
        {openFiles.map((path) => (
          <CodeView
            key={path}
            root={root}
            path={path}
            name={baseName(path)}
            visible={path === activeFile}
            diagnostics={diagnostics.get(pathKey(path))}
            jump={jump?.path === path ? jump.jump : undefined}
            lspEpoch={lspEpoch}
            onInfo={onInfo}
          />
        ))}
      </div>
    </div>
  );
}
