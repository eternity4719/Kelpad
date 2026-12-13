// 中间上半:打开的文件标签页 + 代码查看。每个标签各自留着编辑器,切回来滚动位置还在
import { X } from "lucide-react";
import { baseName, relativePath } from "../lib/api";
import { CodeView, type FileInfo } from "./CodeView";
import { Logo } from "./Logo";

type Props = {
  root: string;
  openFiles: string[];
  activeFile: string | null;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onInfo: (info: FileInfo | null) => void;
};

export function EditorPane({ root, openFiles, activeFile, onActivate, onClose, onInfo }: Props) {
  if (openFiles.length === 0) {
    return (
      <div className="editor-pane">
        <div className="editor-empty">
          <Logo size={72} muted />
          <p>在左边目录树里点一个文件来查看</p>
          <ul className="hints">
            <li><kbd>Ctrl</kbd> + <kbd>F</kbd> 在代码里搜索</li>
            <li><kbd>Ctrl</kbd> + <kbd>W</kbd> 关闭当前文件</li>
            <li><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> 新开终端</li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-pane">
      <div className="tabs">
        {openFiles.map((path) => (
          <div
            key={path}
            className={`tab${path === activeFile ? " active" : ""}`}
            title={relativePath(root, path)}
            onClick={() => onActivate(path)}
            onAuxClick={(e) => e.button === 1 && onClose(path)}
          >
            <span className="tab-name">{baseName(path)}</span>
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
        ))}
      </div>
      <div className="editor-body">
        {openFiles.map((path) => (
          <CodeView key={path} path={path} name={baseName(path)} visible={path === activeFile} onInfo={onInfo} />
        ))}
      </div>
    </div>
  );
}
