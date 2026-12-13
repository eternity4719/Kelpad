//! 和 Windows 外壳打交道:命令行带文件夹启动、资源管理器右键菜单「用 Kelpad 打开」、在资源管理器中显示文件。

use crate::proc;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

/// 命令行参数里第一个存在的文件夹(相对路径按 cwd 算);右键菜单、`Kelpad.exe D:\proj` 都走这里
pub fn folder_arg(args: &[String], cwd: &str) -> Option<String> {
    args.iter().skip(1).filter(|a| !a.starts_with('-')).find_map(|a| {
        let p = Path::new(a.trim_matches('"'));
        let full = if p.is_absolute() { p.to_path_buf() } else { Path::new(cwd).join(p) };
        let full = full.canonicalize().ok()?;
        full.is_dir().then(|| strip_unc(&full))
    })
}

/// canonicalize 在 Windows 上会加 `\\?\` 前缀,去掉
fn strip_unc(p: &Path) -> String {
    let s = p.to_string_lossy();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_owned()
}

/// 启动时命令行带的文件夹,界面加载完来取
#[tauri::command]
pub fn startup_folder() -> Option<String> {
    let args: Vec<String> = std::env::args().collect();
    let cwd = std::env::current_dir().ok()?.to_string_lossy().into_owned();
    folder_arg(&args, &cwd)
}

/// 在资源管理器里打开所在文件夹并选中它
#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;
    // /select, 后面的路径要和它连成一个参数、整体带引号,Command::arg 的转义方式 explorer 不认,只能 raw_arg
    Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{path}\""))
        .creation_flags(CREATE_BREAKAWAY_FROM_JOB)
        .spawn()
        .map(drop)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn path_is_dir(path: String) -> bool {
    Path::new(&path).is_dir()
}

// ---------- 资源管理器右键菜单 ----------

/// 右键文件夹图标、文件夹空白处各一个
const MENU_KEYS: [(&str, &str); 2] = [
    (r"HKCU\Software\Classes\Directory\shell\Kelpad", "%1"),
    (r"HKCU\Software\Classes\Directory\Background\shell\Kelpad", "%V"),
];

fn reg(args: &[&str]) -> bool {
    proc::hidden(Path::new("reg.exe")).args(args).output().map(|o| o.status.success()).unwrap_or(false)
}

fn exe() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|e| e.to_string())
}

/// 右键菜单里现在登记的是哪个 exe(没登记返回 None)
fn registered_command() -> Option<String> {
    let key = format!(r"{}\command", MENU_KEYS[0].0);
    let out = proc::hidden(Path::new("reg.exe")).args(["query", &key, "/ve"]).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[tauri::command]
pub fn context_menu_enabled() -> bool {
    registered_command().is_some()
}

/// 开:写 HKCU(不用管理员);关:整个删掉。label 是菜单上显示的字,跟着界面语言
#[tauri::command]
pub fn set_context_menu(enable: bool, label: String) -> Result<(), String> {
    if !enable {
        for (key, _) in MENU_KEYS {
            reg(&["delete", key, "/f"]);
        }
        return Ok(());
    }
    let exe = exe()?;
    let exe = exe.to_string_lossy();
    for (key, arg) in MENU_KEYS {
        let command = format!("\"{exe}\" \"{arg}\"");
        let icon = format!("\"{exe}\",0");
        let ok = reg(&["add", key, "/ve", "/d", &label, "/f"])
            && reg(&["add", key, "/v", "Icon", "/d", &icon, "/f"])
            && reg(&["add", &format!(r"{key}\command"), "/ve", "/d", &command, "/f"]);
        if !ok {
            return Err(crate::tr!("写注册表失败:{key}", "Failed to write the registry: {key}"));
        }
    }
    Ok(())
}

/// 启动时:右键菜单开着、但登记的不是现在这个 exe(免安装版挪过位置),改成现在的路径
pub fn sync_context_menu() {
    let (Some(current), Ok(exe)) = (registered_command(), exe()) else {
        return;
    };
    if current.to_lowercase().contains(&exe.to_string_lossy().to_lowercase()) {
        return;
    }
    let label = crate::tr!("用 Kelpad 打开", "Open with Kelpad");
    let _ = set_context_menu(true, label);
}
