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
use parking_lot::Mutex;
use serde_json::{Value, json};
use std::collections::HashMap;
#[cfg(windows)]
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewWindow, WindowEvent};
use tauri_plugin_window_state::StateFlags;

/// 多窗口的记账:终端归哪个窗口(窗口关掉时一起结束)、新窗口要接手的东西(从别的窗口搬过来的项目和终端)
#[derive(Default)]
struct Desk {
    owners: Mutex<HashMap<u32, String>>,
    handoffs: Mutex<HashMap<String, Value>>,
    /// 整个程序在退出(macOS 的 Cmd+Q):窗口一个个关掉时别当成「只关了这一个」
    exiting: AtomicBool,
}

/// 界面调后端的通用入口,命令表在 kelpad_core::commands
#[tauri::command]
async fn call(core: State<'_, Core>, cmd: String, args: Value) -> Result<Value, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || core.call(&cmd, args)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn pty_spawn(
    window: WebviewWindow,
    ptys: State<'_, Ptys>,
    desk: State<'_, Desk>,
    id: u32,
    shell: String,
    cwd: String,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
) -> Result<(), String> {
    ptys.spawn(id, &shell, &cwd, cols, rows, Box::new(move |e| on_event.send(e).is_ok()))?;
    desk.owners.lock().insert(id, window.label().to_owned());
    Ok(())
}

/// 终端要搬到别的窗口:先挂起,输出攒在后端,等新窗口接上
#[tauri::command]
fn pty_detach(ptys: State<'_, Ptys>, id: u32) {
    ptys.detach(id)
}

/// 新窗口接上搬过来的终端;终端已经没了返回 false
#[tauri::command]
fn pty_attach(window: WebviewWindow, ptys: State<'_, Ptys>, desk: State<'_, Desk>, id: u32, on_event: Channel<PtyEvent>) -> bool {
    let ok = ptys.attach(id, Box::new(move |e| on_event.send(e).is_ok()));
    if ok {
        desk.owners.lock().insert(id, window.label().to_owned());
    }
    ok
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
fn pty_kill(ptys: State<'_, Ptys>, desk: State<'_, Desk>, id: u32) {
    desk.owners.lock().remove(&id);
    ptys.kill(id)
}

/// 开一个新窗口,返回它的编号。handoff:要交给它的项目和终端(从别的窗口搬过去的),新窗口加载完自己来拿。
/// 必须是 async 命令:Windows 上在同步命令里建窗口会死锁(WebView2 的问题,Tauri 文档写着),点一下整个程序卡死
#[tauri::command]
async fn open_window(app: AppHandle, core: State<'_, Core>, desk: State<'_, Desk>, handoff: Option<Value>) -> Result<String, String> {
    let label = core.windows.next_label();
    if let Some(h) = handoff {
        desk.handoffs.lock().insert(label.clone(), h);
    }
    create_window(&app, &label).map_err(|e| e.to_string())?;
    Ok(label)
}

#[tauri::command]
fn take_handoff(window: WebviewWindow, desk: State<'_, Desk>) -> Option<Value> {
    desk.handoffs.lock().remove(window.label())
}

/// 照主窗口的配置(大小、最小尺寸、底色、先藏着等界面上完色)开一个窗口;位置大小由 window-state 插件按编号恢复
fn create_window(app: &AppHandle, label: &str) -> tauri::Result<()> {
    let mut config = app.config().app.windows.iter().find(|w| w.label == "main").cloned().unwrap_or_default();
    config.label = label.to_owned();
    tauri::WebviewWindowBuilder::from_config(app, &config)?.build()?;
    show_later(app, label);
    Ok(())
}

/// 兜底:界面正常会在上完色后自己让窗口显示;万一出错没发,3 秒后这里显示,不会开着程序却看不见窗口
fn show_later(app: &AppHandle, label: &str) {
    let handle = app.clone();
    let label = label.to_owned();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        if let Some(w) = handle.get_webview_window(&label)
            && !w.is_visible().unwrap_or(true)
        {
            let _ = w.show();
            let _ = w.set_focus();
        }
    });
}

/// 关掉了一个窗口:它的终端结束。程序没跟着退出的话,项目还给最近用过的窗口(不丢,只是没了终端)
fn window_closed(app: &AppHandle, label: &str) {
    let desk = app.state::<Desk>();
    let ptys = app.state::<Ptys>();
    let ids: Vec<u32> = desk.owners.lock().iter().filter(|(_, l)| *l == label).map(|(id, _)| *id).collect();
    for id in ids {
        desk.owners.lock().remove(&id);
        ptys.kill(id);
    }
    app.state::<Core>().windows.forget(label);
    // Windows 上退出程序就是把窗口一个个关掉(任务栏「关闭所有窗口」也是):等 2 秒再还项目,
    // 这期间程序退出了(最后一个窗口也关了)就不还,几个窗口下次原样恢复
    let app = app.clone();
    let label = label.to_owned();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        return_projects(&app, &label);
    });
}

fn return_projects(app: &AppHandle, label: &str) {
    // 被关的窗口可能还在列表里,只看别的
    let others = app.webview_windows().into_keys().any(|l| l != label);
    if app.state::<Desk>().exiting.load(Ordering::SeqCst) || !others {
        return;
    }
    let core = app.state::<Core>();
    let Some(state) = core.windows.close(label) else {
        return;
    };
    let projects: Vec<Value> = state["projects"].as_array().cloned().unwrap_or_default();
    if projects.is_empty() {
        return;
    }
    let target = core.windows.latest().or_else(|| app.webview_windows().into_keys().find(|l| l != label));
    if let Some(target) = target {
        let _ = app.emit_to(target.as_str(), "projects-returned", json!(projects));
    }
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
    let emit: kelpad_core::Emit = Arc::new(move |target, name, payload| {
        let _ = match target {
            Some(label) => emit_app.emit_to(label, name, payload),
            None => emit_app.emit(name, payload),
        };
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
        // 文件夹交给开着这个项目的窗口,没有就给最近用过的那个
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let dir = shell::folder_arg(&args, &cwd);
            let core = app.state::<Core>();
            let target = dir
                .as_deref()
                .and_then(|d| core.windows.owner_of_path(d))
                .or_else(|| core.windows.latest())
                .filter(|l| app.get_webview_window(l).is_some())
                .unwrap_or_else(|| "main".to_owned());
            if let Some(w) = app.get_webview_window(&target).or_else(|| app.webview_windows().into_values().next()) {
                let _ = w.unminimize();
                let _ = w.set_focus();
                if let Some(dir) = dir {
                    let _ = app.emit_to(w.label(), "open-folder", dir);
                }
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
        .manage(Desk::default())
        .setup(|app| {
            let core = setup_core(app.handle())?;
            // 上次退出时开着的其他窗口一起开出来(主窗口由配置文件开)
            let extra = core.windows.restored_extra();
            app.manage(core);
            show_later(app.handle(), "main");
            for label in extra {
                create_window(app.handle(), &label)?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            call,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill,
            pty_detach,
            pty_attach,
            open_window,
            take_handoff,
            open_url,
            open_settings,
            shell::startup_folder,
            shell::reveal_in_explorer,
            shell::context_menu_enabled,
            shell::set_context_menu,
        ])
        .build(tauri::generate_context!())
        .expect("Kelpad 启动失败")
        .run(|app, event| match event {
            RunEvent::WindowEvent { label, event: WindowEvent::Focused(true), .. } => {
                app.state::<Core>().windows.focus(&label);
            }
            RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } => window_closed(app, &label),
            RunEvent::ExitRequested { .. } => app.state::<Desk>().exiting.store(true, Ordering::SeqCst),
            _ => {}
        });
}
