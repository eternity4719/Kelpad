//! 终端:每个标签页一个伪终端(Windows 上是 ConPTY,Linux 上是 openpty),
//! 输出转成 base64 交给调用方的回调(桌面版发 Tauri Channel,网页版发 WebSocket)。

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

/// 终端的输出和退出往哪送;返回 false 表示那头没人了(窗口关了、网页断了),不用再读
pub type OnEvent = Box<dyn Fn(PtyEvent) -> bool + Send + Sync>;

#[derive(Serialize)]
pub struct ShellInfo {
    id: &'static str,
    label: &'static str,
}

#[cfg(windows)]
const PWSH: &str = r"C:\Program Files\PowerShell\7\pwsh.exe";
#[cfg(windows)]
const GIT_BASH: &str = r"C:\Program Files\Git\bin\bash.exe";

/// 本机能开的终端,第一个是默认的。名字是中文原文,界面按语言翻
#[cfg(windows)]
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

#[cfg(unix)]
const UNIX_SHELLS: [(&str, &str, &str); 4] =
    [("bash", "Bash", "/bin/bash"), ("zsh", "Zsh", "/bin/zsh"), ("fish", "Fish", "/usr/bin/fish"), ("sh", "sh", "/bin/sh")];

#[cfg(unix)]
pub fn list_shells() -> Vec<ShellInfo> {
    UNIX_SHELLS
        .iter()
        .filter(|(_, _, path)| Path::new(path).exists())
        .map(|&(id, label, _)| ShellInfo { id, label })
        .collect()
}

#[cfg(windows)]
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

/// Linux:登录式交互 shell(读 ~/.profile,PATH 这些和 ssh 进去一样)
#[cfg(unix)]
fn command_for(shell: &str) -> Result<CommandBuilder, String> {
    let Some((_, _, path)) = UNIX_SHELLS.iter().find(|(id, _, _)| *id == shell) else {
        return Err(crate::tr!("不认识的终端类型:{shell}", "Unknown shell: {shell}"));
    };
    let mut c = CommandBuilder::new(path);
    if shell != "sh" {
        c.arg("-l");
    }
    Ok(c)
}

impl Ptys {
    pub fn spawn(&self, id: u32, shell: &str, cwd: &str, cols: u16, rows: u16, on_event: OnEvent) -> Result<(), String> {
        let pair = native_pty_system()
            .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| crate::tr!("开终端失败:{e}", "Failed to open terminal: {e}"))?;

        let mut cmd = command_for(shell)?;
        cmd.cwd(cwd);
        // 从别的程序里启动 Kelpad 时可能带着 NO_COLOR(比如 Claude Code 的工具进程),终端里的程序会全变成黑白
        cmd.env_remove("NO_COLOR");
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "Kelpad");
        // 这个标签的编号:里面跑的 AI(Claude Code)经 MCP 标记自己这个标签的状态时用
        cmd.env("KELPAD_TERMINAL_ID", id.to_string());

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| crate::tr!("启动 {shell} 失败:{e}", "Failed to start {shell}: {e}"))?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let killer = child.clone_killer();
        self.0.lock().insert(id, Session { writer, master: pair.master, killer });

        let on_event = Arc::new(on_event);
        let data_out = on_event.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 32 * 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if !data_out(PtyEvent::Data { b64: STANDARD.encode(&buf[..n]) }) {
                            break;
                        }
                    }
                }
            }
        });

        // ConPTY 在程序退出后不会自己让读端读到结尾,要把伪终端关掉;关之前稍等,让最后一点输出读完
        let ptys = self.clone();
        thread::spawn(move || {
            let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
            thread::sleep(Duration::from_millis(150));
            ptys.0.lock().remove(&id);
            on_event(PtyEvent::Exit { code });
        });
        Ok(())
    }

    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let mut map = self.0.lock();
        let Some(session) = map.get_mut(&id) else {
            return Ok(());
        };
        session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        session.writer.flush().map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.0.lock();
        let Some(session) = map.get(&id) else {
            return Ok(());
        };
        session
            .master
            .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| e.to_string())
    }

    /// 全部结束(网页断开时)
    pub fn kill_all(&self) {
        let sessions: Vec<Session> = self.0.lock().drain().map(|(_, s)| s).collect();
        for mut s in sessions {
            let _ = s.killer.kill();
        }
    }

    /// 关标签页:结束整个终端进程。退出事件照常由等待线程发
    pub fn kill(&self, id: u32) {
        let Some(mut session) = self.0.lock().remove(&id) else {
            return;
        };
        let _ = session.killer.kill();
    }
}
