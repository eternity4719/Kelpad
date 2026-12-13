//! 目录树和看代码用的文件读取。只读,不写项目里的任何文件。

use serde::Serialize;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

/// 超过这么大的文件不打开:看代码用不着,读进编辑器还会卡
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    dir: bool,
}

/// 列一层目录:文件夹在前,同类按名字排(不分大小写)。只藏 `.git`,别的隐藏文件照常显示。
#[tauri::command]
pub fn list_dir(path: String) -> Result<Vec<Entry>, String> {
    let read = fs::read_dir(&path).map_err(|e| format!("打不开 {path}:{e}"))?;
    let mut entries: Vec<Entry> = read
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if name == ".git" {
                return None;
            }
            // 符号链接按它指向的东西算
            let dir = fs::metadata(e.path()).map(|m| m.is_dir()).unwrap_or(false);
            Some(Entry { name, path: e.path().to_string_lossy().into_owned(), dir })
        })
        .collect();
    entries.sort_by(|a, b| b.dir.cmp(&a.dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(entries)
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FileContent {
    Text { text: String, mtime: u64, encoding: &'static str },
    Binary { size: u64 },
    TooLarge { size: u64 },
}

#[tauri::command]
pub fn read_file(path: String) -> Result<FileContent, String> {
    let meta = fs::metadata(&path).map_err(|e| format!("读不了 {path}:{e}"))?;
    let size = meta.len();
    if size > MAX_FILE_BYTES {
        return Ok(FileContent::TooLarge { size });
    }
    let bytes = fs::read(&path).map_err(|e| format!("读不了 {path}:{e}"))?;
    let mtime = mtime_of(&meta);
    let Some((text, encoding)) = decode(&bytes) else {
        return Ok(FileContent::Binary { size });
    };
    Ok(FileContent::Text { text, mtime, encoding })
}

/// 按 BOM → UTF-8 → GBK 的顺序认编码;前 8 KB 里有 NUL 又没有 UTF-16 BOM 的当二进制
fn decode(bytes: &[u8]) -> Option<(String, &'static str)> {
    if let Some((enc, bom_len)) = encoding_rs::Encoding::for_bom(bytes) {
        let (text, _) = enc.decode_without_bom_handling(&bytes[bom_len..]);
        return Some((text.into_owned(), enc.name()));
    }
    let head = &bytes[..bytes.len().min(8192)];
    if head.contains(&0) {
        return None;
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return Some((text.to_owned(), "UTF-8"));
    }
    let (text, _, had_errors) = encoding_rs::GBK.decode(bytes);
    if had_errors {
        // GBK 也解不通就按 UTF-8 硬解,坏字节显示成 �
        return Some((String::from_utf8_lossy(bytes).into_owned(), "UTF-8"));
    }
    Some((text.into_owned(), "GBK"))
}

fn mtime_of(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 打开的文件被外面(cc、git)改了没有:前端隔一会儿问一次,变了就重读
#[tauri::command]
pub fn file_mtime(path: String) -> Option<u64> {
    fs::metadata(path).ok().map(|m| mtime_of(&m))
}

/// 当前分支名,直接读 `.git/HEAD`,不起 git 进程。分离头指针时返回提交号前 7 位,不是 git 仓库返回 None。
#[tauri::command]
pub fn git_branch(path: String) -> Option<String> {
    let dot_git = Path::new(&path).join(".git");
    // worktree 和子模块的 .git 是个文件,里面写着 `gitdir: <真正的目录>`
    let git_dir = if dot_git.is_file() {
        let pointer = fs::read_to_string(&dot_git).ok()?;
        let target = pointer.trim().strip_prefix("gitdir:")?.trim().to_owned();
        Path::new(&path).join(target)
    } else {
        dot_git
    };
    let head = fs::read_to_string(git_dir.join("HEAD")).ok()?;
    let head = head.trim();
    if let Some(branch) = head.strip_prefix("ref: refs/heads/") {
        return Some(branch.to_owned());
    }
    Some(head.chars().take(7).collect())
}
