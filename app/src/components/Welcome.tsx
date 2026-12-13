// 一个项目都没有时的欢迎页
import { FolderPlus } from "lucide-react";
import { Logo } from "./Logo";

export function Welcome({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="welcome">
      <Logo size={112} />
      <h1>Kelpad</h1>
      <p>一个窗口管所有项目:多标签终端、目录树、高亮看代码。</p>
      <button className="primary-btn" onClick={onAdd}>
        <FolderPlus size={16} />
        添加项目文件夹
      </button>
      <p className="dim small">项目会记在左边的列表里,下次打开还在。</p>
    </div>
  );
}
