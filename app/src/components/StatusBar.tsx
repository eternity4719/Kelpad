// 最底下一行:分支、项目路径;右边是当前文件的语言、编码、行数
import { GitBranch } from "lucide-react";
import type { FileInfo } from "./CodeView";

type Props = { path: string | null; branch: string | null; file: FileInfo | null };

export function StatusBar({ path, branch, file }: Props) {
  return (
    <div className="status-bar">
      <div className="status-left">
        {branch && (
          <span className="status-item branch">
            <GitBranch size={12} />
            {branch}
          </span>
        )}
        {path && <span className="status-item dim">{path}</span>}
      </div>
      {file && (
        <div className="status-right">
          <span className="status-item">{file.lines} 行</span>
          <span className="status-item">{file.encoding}</span>
          <span className="status-item">{file.language}</span>
        </div>
      )}
    </div>
  );
}
