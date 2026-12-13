//! 只有 macOS 才有的:菜单栏、从访达打开时补 PATH、用 `open` 打开网址 / 文件 / 访达。

use std::io::Read;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};
use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Wry};

/// 跑 `open`(打开网址、`-t` 用文本编辑器开、`-R` 在访达中显示),不等它:另开线程收尸,不卡界面
pub fn open(args: &[&str]) -> Result<(), String> {
    let mut child = Command::new("open").args(args).spawn().map_err(|e| e.to_string())?;
    thread::spawn(move || child.wait());
    Ok(())
}

/// 从访达、程序坞打开的程序拿不到 shell 配置里的 PATH(只有 /usr/bin:/bin:/usr/sbin:/sbin),
/// Homebrew 装的 git、状态栏命令里用的程序都找不到。启动时问一次登录 shell 的 PATH 换上;3 秒没回就算了,照旧用系统的。
/// 终端里不受影响:终端本来就起登录 shell,自己会读配置
pub fn use_login_path() {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    // printenv 读导出后的环境变量:fish 的 $PATH 是列表,写 "$PATH" 会用空格连起来,printenv 拿到的是冒号分隔的
    let Ok(mut child) = Command::new(&shell)
        .args(["-l", "-c", "/usr/bin/printenv PATH"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return;
    };
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return;
            }
        }
    }
    let mut out = String::new();
    if let Some(mut stdout) = child.stdout.take() {
        let _ = stdout.read_to_string(&mut out);
    }
    // 配置文件里可能 echo 了别的东西,PATH 是最后一行
    let Some(path) = out.lines().map(str::trim).filter(|l| !l.is_empty()).last() else {
        return;
    };
    // SAFETY:run() 一开始就调,这时还没起任何别的线程,没人同时读环境变量
    unsafe { std::env::set_var("PATH", path) };
}

/// 菜单栏。Tauri 自带的那份有「关闭窗口」(Cmd+W),Kelpad 里 Cmd+W 是关文件,所以换成这份:
/// 「编辑」菜单不能少,WebView 里的 Cmd+C / Cmd+V / Cmd+A 靠它才起作用(终端的复制粘贴也是,xterm 接的是复制粘贴事件)
pub fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let app_menu = Submenu::with_items(
        app,
        "Kelpad",
        true,
        &[
            &PredefinedMenuItem::about(app, None, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;
    Menu::with_items(app, &[&app_menu, &edit, &window])
}
