//! 界面状态(项目列表、打开的文件、面板尺寸)存成一份 JSON,在配置目录的 state.json。
//! 内容由前端定,这里只管读写。

use std::fs;
use std::path::{Path, PathBuf};

fn state_path(dir: &Path) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    Ok(dir.join("state.json"))
}

/// 没存过返回 None
pub fn load_state(dir: &Path) -> Result<Option<String>, String> {
    let path = state_path(dir)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path).map(Some).map_err(|e| e.to_string())
}

pub fn save_state(dir: &Path, json: &str) -> Result<(), String> {
    fs::write(state_path(dir)?, json).map_err(|e| e.to_string())
}
