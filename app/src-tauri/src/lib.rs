//! 桌面版(Windows、macOS):逻辑都在 kelpad-core,这里只把它接到 Tauri 上,再加几样只有桌面才有的
//! (资源管理器 / 访达、右键菜单、用文本编辑器打开设置、窗口、macOS 的菜单栏)。

#[cfg(windows)]
mod conpty;
#[cfg(target_os = "macos")]
mod macos;
mod shell;

use kelpad_core::commands::Core;
use kelpad_core::pty::{PtyEvent, Ptys};
#[cfg(windows)]
use kelpad_core::proc;
use kelpad_core::{preview, settings};
use serde_json::Value;
#[cfg(windows)]
use std::path::Path;
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_window_state::StateFlags;

/// 界面调后端的通用入口,命令表在 kelpad_core::commands
#[tauri::command]
async fn call(core: State<'_, Core>, cmd: String, args: Value) -> Result<Value, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || core.call(&cmd, args)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn pty_spawn(
    ptys: State<'_, Ptys>,
    id: u32,
    shell: String,
    cwd: String,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
) -> Result<(), String> {
    ptys.spawn(id, &shell, &cwd, cols, rows, Box::new(move |e| on_event.send(e).is_ok()))
}

#[tauri::command]
fn pty_write(ptys: State<'_, Ptys>, id: u32, data: String) -> Result<(), String> {
    ptys.write(id, &data)
}

#[tauri::command]
fn pty_resize(ptys: State<'_, Ptys>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    ptys.resize(id, cols, rows)
}

#[tauri::command]
fn pty_kill(ptys: State<'_, Ptys>, id: u32) {
    ptys.kill(id)
}

/// 在浏览器里打开网页地址(只认 http/https,防止被拿来起别的程序)
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(kelpad_core::tr!("只能打开网页地址:{url}", "Only web addresses can be opened: {url}"));
    }
    #[cfg(windows)]
    return proc::spawn_detached("explorer.exe", Path::new(&url)).map_err(|e| e.to_string());
    #[cfg(target_os = "macos")]
    return macos::open(&[&url]);
}

/// 用文本编辑器打开设置文件(Windows 记事本,macOS 默认的文本编辑器)
#[tauri::command]
fn open_settings(core: State<'_, Core>) -> Result<(), String> {
    settings::load(&core.config_dir);
    let path = settings::settings_path(&core.config_dir)?;
    #[cfg(windows)]
    return proc::spawn_detached("notepad.exe", &path).map_err(|e| e.to_string());
    #[cfg(target_os = "macos")]
    return macos::open(&["-t", &path.to_string_lossy()]);
}

fn setup_core(app: &AppHandle) -> Result<Core, Box<dyn std::error::Error>> {
    let config_dir = app.path().app_config_dir()?;
    let emit_app = app.clone();
    let emit: kelpad_core::Emit = Arc::new(move |name, payload| {
        let _ = emit_app.emit(name, payload);
    });
    // 先起预览小服务拿到端口,网址前缀才定得下来;小服务和命令表共用同一份口令表
    let previews = preview::Previews::default();
    let port = preview::serve(previews.clone(), None)?;
    let mut core = Core::new(emit, config_dir, format!("http://127.0.0.1:{port}/"));
    core.previews = previews;
    // MCP:给 Claude Code 这些 AI 用,只听本机
    let mcp_port = settings::load(&core.config_dir).mcp_port.unwrap_or(settings::DEFAULT_MCP_PORT);
    core.mcp.serve_local(mcp_port);
    Ok(core)
}

pub fn run() {
    #[cfg(windows)]
    {
        proc::contain_children();
        // 开第一个终端之前:换成自带的新版 ConPTY(系统自带的会把灰色的「暗淡」字变成白的)
        conpty::use_bundled();
    }
    // 从访达、程序坞打开的程序 PATH 只有系统那几个目录,git、Homebrew 装的命令找不到;起任何线程之前补上
    #[cfg(target_os = "macos")]
    macos::use_login_path();
    shell::sync_context_menu();
    let builder = tauri::Builder::default();
    // Tauri 自带的 macOS 菜单有「关闭窗口」(Cmd+W),会和 Kelpad 的 Cmd+W(关文件)撞,换成自己的
    #[cfg(target_os = "macos")]
    let builder = builder.menu(macos::menu);
    builder
        // 必须第一个注册:再开一个 Kelpad 时把参数(右键菜单传来的文件夹)交给已经开着的这个,自己退出
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(dir) = shell::folder_arg(&args, &cwd) {
                let _ = app.emit("open-folder", dir);
            }
        }))
        // 记位置、大小、是否最大化,但不管「显示没有」:窗口要等界面按主题上完色再显示(见下面 setup 和 main.tsx),
        // 让它恢复「显示」会提前把还没上色的窗口弹出来,浅色主题启动时闪一下深色
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .manage(Ptys::default())
        .setup(|app| {
            let core = setup_core(app.handle())?;
            app.manage(core);
            // 兜底:界面正常会在上完色后自己让窗口显示;万一出错没发,3 秒后这里显示,不会开着程序却看不见窗口
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                if let Some(w) = handle.get_webview_window("main")
                    && !w.is_visible().unwrap_or(true)
                {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            call,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill,
            open_url,
            open_settings,
            shell::startup_folder,
            shell::reveal_in_explorer,
            shell::context_menu_enabled,
            shell::set_context_menu,
        ])
        .build(tauri::generate_context!())
        .expect("Kelpad 启动失败")
        .run(|_, _| {});
}
