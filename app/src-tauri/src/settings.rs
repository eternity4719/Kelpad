//! 用户设置:%APPDATA%\com.kelpad.app\settings.json,手动编辑(界面里「设置」弹窗有按钮用记事本打开)。
//! 每次用到现读,改完不用重启。没有这个文件时第一次读会写一份带说明的默认设置。

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// 远端地址里含 `match` 的仓库,推送/拉取/抓取时在 git 后面加上这些参数(比如换凭据助手、关代理)
    pub git_remote_args: Vec<RemoteArgs>,
    /// 语言服务总开关
    pub lsp_enabled: Option<bool>,
    /// 按语言服务 id 覆盖启动命令,或 `{"disabled": true}` 关掉某一个
    pub language_servers: HashMap<String, ServerOverride>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct RemoteArgs {
    #[serde(rename = "match")]
    pub pattern: String,
    pub args: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct ServerOverride {
    pub disabled: bool,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
}

const TEMPLATE: &str = r#"{
  "// 说明": "改完保存即生效,不用重启 Kelpad",
  "gitRemoteArgs": [],
  "lspEnabled": true,
  "languageServers": {}
}
"#;

pub fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Settings {
    let Ok(path) = settings_path(app) else {
        return Settings::default();
    };
    if !path.exists() {
        let _ = fs::write(&path, TEMPLATE);
    }
    fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// 用记事本打开设置文件
#[tauri::command]
pub fn open_settings(app: AppHandle) -> Result<(), String> {
    load(&app);
    let path = settings_path(&app)?;
    crate::proc::spawn_detached("notepad.exe", &path).map_err(|e| e.to_string())
}
