//! 用户设置:%APPDATA%\com.kelpad.app\settings.json。字体字号在界面的设置弹窗里改,
//! Git、语言服务这些手写(弹窗里有按钮用记事本打开)。每次用到现读,改完不用重启。
//! 没有这个文件时第一次读会写一份带说明的默认设置。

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
    /// 字体、字号(设置弹窗里改,不用手写)
    pub appearance: Appearance,
}

/// 没填的用界面里的默认值;字体名只写首选的那一个,界面会在后面补上兜底字体
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Appearance {
    /// 界面语言:zh-CN / en,不填跟随系统
    pub language: Option<String>,
    pub ui_font: Option<String>,
    pub ui_size: Option<f64>,
    pub code_font: Option<String>,
    pub code_size: Option<f64>,
    pub term_font: Option<String>,
    pub term_size: Option<f64>,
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
        // 记事本存的可能带 BOM,serde_json 不认
        .and_then(|s| serde_json::from_str(s.trim_start_matches('\u{feff}')).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_appearance(app: AppHandle) -> Appearance {
    load(&app).appearance
}

/// 只改 appearance 这一项,文件里别的内容(包括手写的说明)原样留着
#[tauri::command]
pub fn save_appearance(app: AppHandle, appearance: Appearance) -> Result<(), String> {
    load(&app);
    let path = settings_path(&app)?;
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let mut doc: serde_json::Value =
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|e| {
            crate::tr!("settings.json 格式不对,先改好再保存:{e}", "settings.json is invalid, fix it before saving: {e}")
        })?;
    let obj = doc
        .as_object_mut()
        .ok_or_else(|| crate::tr!("settings.json 最外层要是 {{}}", "settings.json must be a {{}} object"))?;
    obj.insert("appearance".into(), serde_json::to_value(appearance).map_err(|e| e.to_string())?);
    let text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    fs::write(&path, text + "\n").map_err(|e| e.to_string())
}

/// 本机装了的字体(注册表里系统的和当前用户的),给设置里的字体框做提示
#[tauri::command]
pub fn list_fonts() -> Vec<String> {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    let mut names: Vec<String> = [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER]
        .into_iter()
        .flat_map(font_value_names)
        .flat_map(|n| family_names(&n))
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup();
    names
}

/// 注册表里 Fonts 键下的值名,形如 `Cascadia Mono Bold (TrueType)`
fn font_value_names(root: windows_sys::Win32::System::Registry::HKEY) -> Vec<String> {
    use windows_sys::Win32::System::Registry::{HKEY, KEY_READ, RegCloseKey, RegEnumValueW, RegOpenKeyExW};
    let sub: Vec<u16> = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\0".encode_utf16().collect();
    let mut out = Vec::new();
    // SAFETY:缓冲区和长度都是本地变量,键用完就关
    unsafe {
        let mut key: HKEY = std::ptr::null_mut();
        if RegOpenKeyExW(root, sub.as_ptr(), 0, KEY_READ, &mut key) != 0 {
            return out;
        }
        let mut buf = vec![0u16; 512];
        for i in 0.. {
            let mut len = buf.len() as u32;
            let r = RegEnumValueW(
                key,
                i,
                buf.as_mut_ptr(),
                &mut len,
                std::ptr::null(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
            if r != 0 {
                break;
            }
            out.push(String::from_utf16_lossy(&buf[..len as usize]));
        }
        RegCloseKey(key);
    }
    out
}

const STYLE_WORDS: &[&str] = &[
    "regular", "bold", "italic", "oblique", "light", "semilight", "semibold", "demibold", "medium", "black", "heavy",
    "thin", "extralight", "ultralight", "extrabold", "ultrabold", "book", "condensed", "semicondensed",
];

/// `Microsoft YaHei & Microsoft YaHei UI Bold (TrueType)` → [`Microsoft YaHei`, `Microsoft YaHei UI`]
fn family_names(value: &str) -> Vec<String> {
    let base = value.split(" (").next().unwrap_or(value);
    base.split(" & ")
        .filter_map(|part| {
            let mut words: Vec<&str> = part.split_whitespace().collect();
            while words.len() > 1 && STYLE_WORDS.contains(&words[words.len() - 1].to_lowercase().as_str()) {
                words.pop();
            }
            let name = words.join(" ");
            (!name.is_empty()).then_some(name)
        })
        .collect()
}

/// 用记事本打开设置文件
#[tauri::command]
pub fn open_settings(app: AppHandle) -> Result<(), String> {
    load(&app);
    let path = settings_path(&app)?;
    crate::proc::spawn_detached("notepad.exe", &path).map_err(|e| e.to_string())
}
