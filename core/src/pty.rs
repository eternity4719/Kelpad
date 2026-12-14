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
    /// 要写进终端的字:交给这个终端自己的写线程。程序不读输入时写会卡住,不能在调用方(界面线程、WebSocket 循环)里写
    input: std::sync::mpsc::Sender<Vec<u8>>,
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    /// 终端进程号(Linux 上关终端时兜底整组结束)
    pid: Option<u32>,
}

#[derive(Default, Clone)]
pub struct Ptys {
    sessions: Arc<Mutex<HashMap<u32, Session>>>,
    /// 每个终端的输出往哪送。和 sessions 分开放:进程退出后会话就删了,
    /// 但正在搬窗口(挂起)的终端,退出事件要留着等新窗口接上再交过去
    sinks: Arc<Mutex<HashMap<u32, Arc<Mutex<Sink>>>>>,
}

/// 输出的去处:接着的回调,或者挂起时先攒着(终端搬到另一个窗口的那一小会儿)
enum Sink {
    Live(OnEvent),
    Parked { events: Vec<PtyEvent>, bytes: usize },
}

/// 挂起时最多攒这么多输出,再多扔最早的(搬窗口只要几百毫秒,正常攒不到)
const PARK_LIMIT: usize = 8 * 1024 * 1024;

/// 交一条输出;返回 false 表示那头没人了,不用再读
fn deliver(sink: &Mutex<Sink>, event: PtyEvent) -> bool {
    let mut sink = sink.lock();
    match &mut *sink {
        Sink::Live(f) => f(event),
        Sink::Parked { events, bytes } => {
            if let PtyEvent::Data { b64 } = &event {
                *bytes += b64.len();
            }
            events.push(event);
            while *bytes > PARK_LIMIT && events.len() > 1 {
                if let PtyEvent::Data { b64 } = events.remove(0) {
                    *bytes -= b64.len();
                }
            }
            true
        }
    }
}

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

/// id、名字、可能装在哪(按顺序找第一个存在的;fish 在 Mac 上一般是 Homebrew 装的)
#[cfg(unix)]
const UNIX_SHELLS: [(&str, &str, &[&str]); 4] = [
    ("bash", "Bash", &["/bin/bash"]),
    ("zsh", "Zsh", &["/bin/zsh"]),
    ("fish", "Fish", &["/usr/bin/fish", "/opt/homebrew/bin/fish", "/usr/local/bin/fish"]),
    ("sh", "sh", &["/bin/sh"]),
];

/// 排第一当默认的:macOS 的默认 shell 是 zsh(系统自带的 bash 停在 3.2),Linux 用 bash
#[cfg(unix)]
const DEFAULT_SHELL: &str = if cfg!(target_os = "macos") { "zsh" } else { "bash" };

#[cfg(unix)]
fn shell_path(candidates: &[&'static str]) -> Option<&'static str> {
    candidates.iter().copied().find(|p| Path::new(p).exists())
}

#[cfg(unix)]
pub fn list_shells() -> Vec<ShellInfo> {
    let mut shells: Vec<ShellInfo> = UNIX_SHELLS
        .iter()
        .filter(|(_, _, paths)| shell_path(paths).is_some())
        .map(|&(id, label, _)| ShellInfo { id, label })
        .collect();
    if let Some(i) = shells.iter().position(|s| s.id == DEFAULT_SHELL) {
        let s = shells.remove(i);
        shells.insert(0, s);
    }
    shells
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

/// Linux / macOS:登录式交互 shell(读 ~/.profile、~/.zprofile,PATH 这些和 ssh 进去、和系统终端一样)
#[cfg(unix)]
fn command_for(shell: &str) -> Result<CommandBuilder, String> {
    let path = UNIX_SHELLS.iter().find(|(id, _, _)| *id == shell).and_then(|(_, _, paths)| shell_path(paths));
    let Some(path) = path else {
        return Err(crate::tr!("不认识的终端类型:{shell}", "Unknown shell: {shell}"));
    };
    let mut c = CommandBuilder::new(path);
    if shell != "sh" {
        c.arg("-l");
    }
    // 从访达打开的程序没有 LANG,shell 按 C 语言环境跑,中文显示成问号、输入法打不进中文(系统终端会自己设上)
    #[cfg(target_os = "macos")]
    if std::env::var_os("LANG").is_none() && std::env::var_os("LC_ALL").is_none() {
        c.env("LANG", "en_US.UTF-8");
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
        let pid = child.process_id();
        let (input, queue) = std::sync::mpsc::channel::<Vec<u8>>();
        thread::spawn(move || {
            let mut writer = writer;
            // 会话被移除(关标签、进程退出)时发送端跟着丢掉,这里收到 Err 就结束
            while let Ok(bytes) = queue.recv() {
                if writer.write_all(&bytes).and_then(|()| writer.flush()).is_err() {
                    break;
                }
            }
        });
        self.sessions.lock().insert(id, Session { input, master: pair.master, killer, pid });

        let sink = Arc::new(Mutex::new(Sink::Live(on_event)));
        self.sinks.lock().insert(id, sink.clone());
        let data_out = sink.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 32 * 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if !deliver(&data_out, PtyEvent::Data { b64: STANDARD.encode(&buf[..n]) }) {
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
            ptys.sessions.lock().remove(&id);
            deliver(&sink, PtyEvent::Exit { code });
            // 挂起着的留下,等新窗口接上把退出事件拿走
            if matches!(*sink.lock(), Sink::Live(_)) {
                ptys.sinks.lock().remove(&id);
            }
        });
        Ok(())
    }

    /// 挂起:输出先攒着,不往原来的窗口送(终端要搬到另一个窗口)
    pub fn detach(&self, id: u32) {
        let Some(sink) = self.sinks.lock().get(&id).cloned() else {
            return;
        };
        let mut sink = sink.lock();
        if matches!(*sink, Sink::Live(_)) {
            *sink = Sink::Parked { events: Vec::new(), bytes: 0 };
        }
    }

    /// 接上:先把挂起期间攒的交过去,再改成直接送。终端已经没了(或者没挂起过)返回 false
    pub fn attach(&self, id: u32, on_event: OnEvent) -> bool {
        let Some(sink) = self.sinks.lock().get(&id).cloned() else {
            return false;
        };
        let mut guard = sink.lock();
        let Sink::Parked { events, .. } = &mut *guard else {
            return false;
        };
        let events = std::mem::take(events);
        let exited = events.iter().any(|e| matches!(e, PtyEvent::Exit { .. }));
        for e in events {
            on_event(e);
        }
        *guard = Sink::Live(on_event);
        drop(guard);
        if exited {
            self.sinks.lock().remove(&id);
        }
        true
    }

    /// 排进这个终端的写线程,不等写完(按顺序写)
    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let map = self.sessions.lock();
        let Some(session) = map.get(&id) else {
            return Ok(());
        };
        session.input.send(data.as_bytes().to_vec()).map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.sessions.lock();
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
        let sessions: Vec<Session> = self.sessions.lock().drain().map(|(_, s)| s).collect();
        for s in sessions {
            end(s);
        }
    }

    /// 关标签页:结束整个终端进程。退出事件照常由等待线程发
    pub fn kill(&self, id: u32) {
        let Some(session) = self.sessions.lock().remove(&id) else {
            return;
        };
        end(session);
    }
}

/// 结束一个终端。Linux 上 kill 是给 shell 发 SIGHUP,交互式 shell 会转给它的后台任务(`npm run dev &`)一起退;
/// 2 秒后整组还在的(忽略 SIGHUP 的)强制结束,不留孤儿进程占着终端
fn end(mut session: Session) {
    let _ = session.killer.kill();
    #[cfg(unix)]
    if let Some(pid) = session.pid {
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(2));
            crate::proc::kill_tree(pid);
        });
    }
    #[cfg(windows)]
    let _ = session.pid;
}
