//! 终端:每个标签页一个伪终端(Windows 上是 ConPTY),输出转成 base64 经 Channel 推给界面的 xterm.js。

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use parking_lot::Mutex;
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

struct Session {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default, Clone)]
pub struct Ptys(Arc<Mutex<HashMap<u32, Session>>>);

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PtyEvent {
    Data { b64: String },
    Exit { code: u32 },
}

#[derive(Serialize)]
pub struct ShellInfo {
    id: &'static str,
    label: &'static str,
}

const PWSH: &str = r"C:\Program Files\PowerShell\7\pwsh.exe";
const GIT_BASH: &str = r"C:\Program Files\Git\bin\bash.exe";

/// 本机能开的终端,第一个是默认的
#[tauri::command]
pub fn list_shells() -> Vec<ShellInfo> {
    let mut shells = Vec::new();
    if Path::new(PWSH).exists() {
        shells.push(ShellInfo { id: "pwsh", label: "PowerShell 7" });
    }
    shells.push(ShellInfo { id: "powershell", label: "PowerShell" });
    shells.push(ShellInfo { id: "cmd", label: "命令提示符" });
    if Path::new(GIT_BASH).exists() {
        shells.push(ShellInfo { id: "bash", label: "Git Bash" });
    }
    shells
}

fn command_for(shell: &str) -> Result<CommandBuilder, String> {
    let cmd = match shell {
        "pwsh" => {
            let mut c = CommandBuilder::new(PWSH);
            c.arg("-NoLogo");
            c
        }
        "powershell" => {
            let mut c = CommandBuilder::new("powershell.exe");
            c.arg("-NoLogo");
            c
        }
        "cmd" => CommandBuilder::new("cmd.exe"),
        "bash" => {
            let mut c = CommandBuilder::new(GIT_BASH);
            c.args(["--login", "-i"]);
            c
        }
        other => return Err(crate::tr!("不认识的终端类型:{other}", "Unknown shell: {other}")),
    };
    Ok(cmd)
}

#[tauri::command]
pub fn pty_spawn(
    app: AppHandle,
    ptys: State<'_, Ptys>,
    id: u32,
    shell: String,
    cwd: String,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
) -> Result<(), String> {
    let pair = native_pty_system()
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| crate::tr!("开终端失败:{e}", "Failed to open terminal: {e}"))?;

    let mut cmd = command_for(&shell)?;
    cmd.cwd(&cwd);
    // 从别的程序里启动 Kelpad 时可能带着 NO_COLOR(比如 Claude Code 的工具进程),终端里的程序会全变成黑白
    cmd.env_remove("NO_COLOR");
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "Kelpad");

    let mut child = pair.slave.spawn_command(cmd).map_err(|e| crate::tr!("启动 {shell} 失败:{e}", "Failed to start {shell}: {e}"))?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let killer = child.clone_killer();
    ptys.0.lock().insert(id, Session { writer, master: pair.master, killer });

    let data_channel = on_event.clone();
    thread::spawn(move || {
        let mut buf = [0u8; 32 * 1024];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let b64 = STANDARD.encode(&buf[..n]);
                    if data_channel.send(PtyEvent::Data { b64 }).is_err() {
                        break;
                    }
                }
            }
        }
    });

    // ConPTY 在程序退出后不会自己让读端读到结尾,要把伪终端关掉;关之前稍等,让最后一点输出读完
    thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
        thread::sleep(Duration::from_millis(150));
        app.state::<Ptys>().0.lock().remove(&id);
        let _ = on_event.send(PtyEvent::Exit { code });
    });
    Ok(())
}

#[tauri::command]
pub fn pty_write(ptys: State<'_, Ptys>, id: u32, data: String) -> Result<(), String> {
    let mut map = ptys.0.lock();
    let Some(session) = map.get_mut(&id) else {
        return Ok(());
    };
    session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    session.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_resize(ptys: State<'_, Ptys>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let map = ptys.0.lock();
    let Some(session) = map.get(&id) else {
        return Ok(());
    };
    session
        .master
        .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

/// 关标签页:结束整个终端进程。退出事件照常由等待线程发
#[tauri::command]
pub fn pty_kill(ptys: State<'_, Ptys>, id: u32) {
    let Some(mut session) = ptys.0.lock().remove(&id) else {
        return;
    };
    let _ = session.killer.kill();
}
