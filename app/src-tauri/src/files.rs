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
    let read = fs::read_dir(&path).map_err(|e| crate::tr!("打不开 {path}:{e}", "Cannot open {path}: {e}"))?;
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

/// 整个项目的文件列表(相对路径),给 Ctrl+P 快速打开用;遵守 .gitignore,不进 .git
#[tauri::command]
pub async fn list_files(root: String) -> Result<Vec<String>, String> {
    crate::git::blocking(move || {
        let base = Path::new(&root);
        let mut out = Vec::new();
        for entry in walker(&root).build().filter_map(Result::ok) {
            if !entry.file_type().is_some_and(|t| t.is_file()) {
                continue;
            }
            let Ok(rel) = entry.path().strip_prefix(base) else {
                continue;
            };
            out.push(rel.to_string_lossy().into_owned());
            if out.len() >= MAX_LIST {
                break;
            }
        }
        Ok(out)
    })
    .await
}

const MAX_LIST: usize = 100_000;
const MAX_HITS: usize = 2000;
const MAX_SEARCH_BYTES: u64 = 2 * 1024 * 1024;

/// 遵守 .gitignore 的遍历器;隐藏文件照样进(.github、.claude 这类常要搜),只跳过 .git
fn walker(root: &str) -> ignore::WalkBuilder {
    let mut b = ignore::WalkBuilder::new(root);
    b.hidden(false).git_global(false).require_git(false).filter_entry(|e| e.file_name() != ".git");
    b
}

#[derive(Serialize)]
pub struct Hit {
    path: String,
    line: usize,
    col: usize,
    /// 命中的长度(UTF-16),界面上高亮用
    len: usize,
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    hits: Vec<Hit>,
    truncated: bool,
}

/// 全项目搜索。regex = false 时按字面量找;每个命中给行号、列号(UTF-16,和编辑器一致)和那一行
#[tauri::command]
pub async fn search_text(root: String, query: String, regex: bool, case_sensitive: bool) -> Result<SearchResult, String> {
    crate::git::blocking(move || {
        let pattern = if regex { query.clone() } else { regex::escape(&query) };
        let re = regex::RegexBuilder::new(&pattern)
            .case_insensitive(!case_sensitive)
            .build()
            .map_err(|e| crate::tr!("正则写错了:{e}", "Invalid regular expression: {e}"))?;
        let base = Path::new(&root);
        let mut hits = Vec::new();
        for entry in walker(&root).build().filter_map(Result::ok) {
            if !entry.file_type().is_some_and(|t| t.is_file()) {
                continue;
            }
            if entry.metadata().map(|m| m.len() > MAX_SEARCH_BYTES).unwrap_or(true) {
                continue;
            }
            let Ok(bytes) = fs::read(entry.path()) else {
                continue;
            };
            if is_binary(&bytes) {
                continue;
            }
            let (text, _) = decode_text(&bytes);
            let rel = entry.path().strip_prefix(base).unwrap_or(entry.path()).to_string_lossy().into_owned();
            for (i, line) in text.lines().enumerate() {
                let Some(m) = re.find(line) else {
                    continue;
                };
                let col = line[..m.start()].encode_utf16().count();
                let len = m.as_str().encode_utf16().count();
                let shown: String = line.chars().take(300).collect();
                hits.push(Hit { path: rel.clone(), line: i + 1, col, len, text: shown });
                if hits.len() >= MAX_HITS {
                    return Ok(SearchResult { hits, truncated: true });
                }
            }
        }
        Ok(SearchResult { hits, truncated: false })
    })
    .await
}

#[tauri::command]
pub fn read_file(path: String) -> Result<FileContent, String> {
    let meta = fs::metadata(&path).map_err(|e| crate::tr!("读不了 {path}:{e}", "Cannot read {path}: {e}"))?;
    let size = meta.len();
    if size > MAX_FILE_BYTES {
        return Ok(FileContent::TooLarge { size });
    }
    let bytes = fs::read(&path).map_err(|e| crate::tr!("读不了 {path}:{e}", "Cannot read {path}: {e}"))?;
    if is_binary(&bytes) {
        return Ok(FileContent::Binary { size });
    }
    let (text, encoding) = decode_text(&bytes);
    Ok(FileContent::Text { text, mtime: mtime_of(&meta), encoding })
}

/// 前 8 KB 里有 NUL、又没有 UTF-16 BOM 的当二进制
pub fn is_binary(bytes: &[u8]) -> bool {
    if encoding_rs::Encoding::for_bom(bytes).is_some() {
        return false;
    }
    bytes[..bytes.len().min(8192)].contains(&0)
}

/// 按 BOM → UTF-8 → GBK 的顺序认编码
pub fn decode_text(bytes: &[u8]) -> (String, &'static str) {
    if let Some((enc, bom_len)) = encoding_rs::Encoding::for_bom(bytes) {
        let (text, _) = enc.decode_without_bom_handling(&bytes[bom_len..]);
        return (text.into_owned(), enc.name());
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return (text.to_owned(), "UTF-8");
    }
    let (text, _, had_errors) = encoding_rs::GBK.decode(bytes);
    if had_errors {
        // GBK 也解不通就按 UTF-8 硬解,坏字节显示成 �
        return (String::from_utf8_lossy(bytes).into_owned(), "UTF-8");
    }
    (text.into_owned(), "GBK")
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
