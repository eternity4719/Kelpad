//! 界面状态(项目列表、打开的文件、面板尺寸)存成一份 JSON,在 %APPDATA%\com.kelpad.app\state.json。
//! 内容由前端定,这里只管读写。

use std::fs;
use tauri::{AppHandle, Manager};

fn state_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("state.json"))
}

/// 没存过返回 None
#[tauri::command]
pub fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = state_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    fs::write(state_path(&app)?, json).map_err(|e| e.to_string())
}
