// 侧栏下半:当前项目的目录树。展开时才读那一层;窗口切回来、或每隔几秒,重读已展开的目录(cc 新建的文件会冒出来)
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, File, FileCode, FileJson, FileText, Folder, FolderOpen, Image, RefreshCw } from "lucide-react";
import { listDir, type Entry } from "../lib/api";
import { t } from "../lib/i18n";

type Props = {
  root: string;
  rootName: string;
  expanded: string[];
  activeFile: string | null;
  /** Git 改动:小写绝对路径 → 状态字母(M/A/D/U/R) */
  gitMarks: Map<string, string>;
  /** 里面有改动的文件夹(小写绝对路径) */
  gitDirs: Set<string>;
  /** 有报错的文件(小写绝对路径) */
  errorFiles: Set<string>;
  onToggle: (path: string) => void;
  onOpen: (path: string) => void;
  /** 右键一个文件或文件夹(x、y 是鼠标位置) */
  onMenu: (entry: Entry, x: number, y: number) => void;
};

const REFRESH_MS = 4000;

const CODE_EXT = new Set(["kt", "kts", "java", "js", "jsx", "ts", "tsx", "rs", "py", "go", "c", "cpp", "h", "cs", "lua", "gradle", "groovy", "scala", "vue", "html", "css", "scss", "sh", "ps1", "bat", "cmd", "sql"]);
const DATA_EXT = new Set(["json", "jsonc", "yml", "yaml", "toml", "xml", "properties", "ini", "cfg", "lock"]);
const TEXT_EXT = new Set(["md", "markdown", "txt", "log", "csv"]);
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp"]);

function FileIcon({ name }: { name: string }) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (CODE_EXT.has(ext)) return <FileCode size={15} className="fi fi-code" />;
  if (DATA_EXT.has(ext)) return <FileJson size={15} className="fi fi-data" />;
  if (TEXT_EXT.has(ext)) return <FileText size={15} className="fi fi-text" />;
  if (IMAGE_EXT.has(ext)) return <Image size={15} className="fi fi-image" />;
  return <File size={15} className="fi" />;
}

export function FileTree({ root, rootName, expanded, activeFile, gitMarks, gitDirs, errorFiles, onToggle, onOpen, onMenu }: Props) {
  const menu = (e: React.MouseEvent, entry: Entry) => {
    e.preventDefault();
    onMenu(entry, e.clientX, e.clientY);
  };
  const [children, setChildren] = useState<Record<string, Entry[]>>({});
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef<Record<string, string>>({});

  const load = useCallback(async (dir: string) => {
    try {
      const list = await listDir(dir);
      const key = JSON.stringify(list);
      // 内容没变不触发重渲染,定时刷新时很常见
      if (loaded.current[dir] === key) return;
      loaded.current[dir] = key;
      setChildren((prev) => ({ ...prev, [dir]: list }));
      if (dir === root) setError(null);
    } catch (e) {
      if (dir === root) setError(String(e));
    }
  }, [root]);

  const refreshAll = useCallback(() => {
    void load(root);
    for (const dir of expanded) void load(dir);
  }, [load, root, expanded]);

  // 换项目:清掉上一个项目的缓存
  useEffect(() => {
    loaded.current = {};
    setChildren({});
  }, [root]);

  useEffect(() => {
    refreshAll();
    const timer = window.setInterval(() => {
      if (document.hasFocus()) refreshAll();
    }, REFRESH_MS);
    window.addEventListener("focus", refreshAll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshAll);
    };
  }, [refreshAll]);

  const expandedSet = new Set(expanded);

  const renderLevel = (dir: string, depth: number): React.ReactNode => {
    const list = children[dir];
    if (!list) return null;
    return list.map((e) => {
      const pad = { paddingLeft: 10 + depth * 14 };
      const key = e.path.toLowerCase();
      const mark = gitMarks.get(key);
      if (e.dir) {
        const open = expandedSet.has(e.path);
        // 没跟踪的整个文件夹 git 只报文件夹本身
        const dirClass = mark ? ` git-${mark}` : gitDirs.has(key) ? " git-dir" : "";
        return (
          <div key={e.path}>
            <div
              className={`tree-row${dirClass}`}
              style={pad}
              onClick={() => onToggle(e.path)}
              onContextMenu={(ev) => menu(ev, e)}
              title={e.path}
            >
              <ChevronRight size={14} className={`chevron${open ? " open" : ""}`} />
              {open ? <FolderOpen size={15} className="fi fi-folder" /> : <Folder size={15} className="fi fi-folder" />}
              <span className="tree-name">{e.name}</span>
              {!mark && gitDirs.has(key) && <span className="tree-dot" />}
            </div>
            {open && renderLevel(e.path, depth + 1)}
          </div>
        );
      }
      const hasError = errorFiles.has(key);
      return (
        <div
          key={e.path}
          className={`tree-row${e.path === activeFile ? " active" : ""}${mark ? ` git-${mark}` : ""}${hasError ? " has-error" : ""}`}
          style={pad}
          onClick={() => onOpen(e.path)}
          onContextMenu={(ev) => menu(ev, e)}
          title={e.path}
        >
          <span className="chevron-space" />
          <FileIcon name={e.name} />
          <span className="tree-name">{e.name}</span>
          {mark && <span className="tree-mark">{mark}</span>}
        </div>
      );
    });
  };

  return (
    <div className="file-tree">
      <div className="section-head">
        <span className="ellipsis">{rootName}</span>
        <button className="icon-btn" title={t("刷新")} onClick={refreshAll}>
          <RefreshCw size={13} />
        </button>
      </div>
      <div className="tree-body">
        {error ? <div className="tree-error">{error}</div> : renderLevel(root, 0)}
      </div>
    </div>
  );
}
