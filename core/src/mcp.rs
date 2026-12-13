//! MCP 服务:让 AI(Claude Code 这些)操作 Kelpad——打开项目、开终端跑命令、读终端屏幕、往自己开的终端里输入。
//! 典型用法:在另一个项目里开一个独立的 cc,把任务发给它,隔一会儿读屏幕看做完没有;
//! 它只读那个项目自己的 AGENTS.md / CLAUDE.md,不用把当前会话的上下文带过去(比子会话省 token)。
//!
//! 走 MCP 的 Streamable HTTP(只用到「POST 一条 JSON-RPC,直接回 JSON」那部分,不推流)。
//! 实际动作都在界面里(项目列表、终端标签、xterm 画出来的屏幕都在那边),这里只把工具调用转成 `mcp-request` 事件发给界面,
//! 等界面调 `mcp_reply` 回结果。桌面版单独听本机一个端口;网页版挂在自己的 `/mcp` 下。都要带口令(`Authorization: Bearer`)。

use crate::Emit;
use parking_lot::Mutex;
use rand::Rng;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::time::Duration;

/// 界面多久没回就算失败(开项目、开终端都是瞬间的事,读屏幕也是)
const UI_TIMEOUT: Duration = Duration::from_secs(15);

const INSTRUCTIONS: &str = "Kelpad is the user's terminal workbench (projects on the left, tabbed terminals in the middle). \
These tools act on the Kelpad window the user is looking at. \
To hand a task to another project without loading it into your own context: open_project(path), \
new_terminal(project, command: \"claude\"), then send_to_terminal(id, task) and poll read_terminal(id) until it is done \
(the first run in a folder may ask to trust it; read the screen and answer). \
You can only type into and close terminals you opened yourself; read_terminal works on any tab. \
Use set_terminal_status to show progress on a tab (running / done / error); an AI running inside a Kelpad terminal \
finds its own tab id in the environment variable KELPAD_TERMINAL_ID and can mark itself done when it finishes.";

#[derive(Clone)]
pub struct Mcp(Arc<Inner>);

struct Inner {
    emit: Emit,
    token: String,
    next: AtomicU64,
    pending: Mutex<HashMap<u64, mpsc::Sender<Result<Value, String>>>>,
    /// 桌面版的监听状态(给设置里显示):Ok(端口) / Err(为什么起不来)
    listening: Mutex<Option<Result<u16, String>>>,
}

impl Mcp {
    /// 口令存在配置目录的 mcp-token,重启不变,接入命令配一次就一直能用
    pub fn new(emit: Emit, config_dir: &Path) -> Self {
        let path = config_dir.join("mcp-token");
        let token = std::fs::read_to_string(&path).ok().map(|s| s.trim().to_owned()).filter(|s| s.len() >= 32).unwrap_or_else(|| {
            let t: String = (0..24).map(|_| format!("{:02x}", rand::rng().random::<u8>())).collect();
            let _ = std::fs::create_dir_all(config_dir);
            let _ = std::fs::write(&path, &t);
            t
        });
        Self(Arc::new(Inner {
            emit,
            token,
            next: AtomicU64::new(1),
            pending: Mutex::new(HashMap::new()),
            listening: Mutex::new(None),
        }))
    }

    pub fn token(&self) -> &str {
        &self.0.token
    }

    pub fn listening(&self) -> Option<Result<u16, String>> {
        self.0.listening.lock().clone()
    }

    /// 界面做完了回结果
    pub fn reply(&self, id: u64, ok: bool, value: Value) {
        let Some(tx) = self.0.pending.lock().remove(&id) else {
            return;
        };
        let _ = tx.send(if ok { Ok(value) } else { Err(value.as_str().map_or_else(|| value.to_string(), str::to_owned)) });
    }

    /// 让界面做一件事,等它回(会阻塞,别在界面线程上调)
    fn ask(&self, tool: &str, args: Value) -> Result<Value, String> {
        let id = self.0.next.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        self.0.pending.lock().insert(id, tx);
        (self.0.emit)("mcp-request", json!({ "id": id, "tool": tool, "args": args }));
        let got = rx.recv_timeout(UI_TIMEOUT);
        self.0.pending.lock().remove(&id);
        got.map_err(|_| "Kelpad's window did not respond (is it open?)".to_owned())?
    }

    /// 处理一条 JSON-RPC;通知(没有 id)返回 None
    pub fn handle(&self, msg: &Value) -> Option<Value> {
        let id = msg.get("id")?.clone();
        let method = msg.get("method").and_then(Value::as_str).unwrap_or_default();
        let result = match method {
            "initialize" => {
                // 客户端说什么版本就回什么版本(我们只用最基本的请求-回复,各版本都一样)
                let version = msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18");
                Ok(json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": {} },
                    "serverInfo": { "name": "kelpad", "version": env!("CARGO_PKG_VERSION") },
                    "instructions": INSTRUCTIONS,
                }))
            }
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": tools() })),
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or_default();
                let args = msg["params"].get("arguments").cloned().unwrap_or_else(|| json!({}));
                let content = match self.ask(name, args) {
                    Ok(v) => json!({ "content": [{ "type": "text", "text": as_text(&v) }] }),
                    Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
                };
                Ok(content)
            }
            _ => Err(json!({ "code": -32601, "message": format!("method not found: {method}") })),
        };
        Some(match result {
            Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
            Err(e) => json!({ "jsonrpc": "2.0", "id": id, "error": e }),
        })
    }

    /// 一次 HTTP 请求(桌面版的小服务和网页版的 axum 路由共用):返回状态码和要回的 JSON(None = 202 没有内容)
    pub fn handle_http(&self, authorization: Option<&str>, body: &[u8]) -> (u16, Option<String>) {
        let expected = format!("Bearer {}", self.0.token);
        if authorization.is_none_or(|a| !same(a.trim().as_bytes(), expected.as_bytes())) {
            return (401, Some(json!({ "error": "bad or missing token" }).to_string()));
        }
        let Ok(msg) = serde_json::from_slice::<Value>(body) else {
            let err = json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "parse error" } });
            return (400, Some(err.to_string()));
        };
        match self.handle(&msg) {
            Some(reply) => (200, Some(reply.to_string())),
            None => (202, None),
        }
    }

    /// 桌面版:在 127.0.0.1 的这个端口上听(只认本机,核对 Host 防 DNS 重绑定)。起不来记下原因给设置里显示
    pub fn serve_local(&self, port: u16) {
        use std::io::{BufRead, BufReader, Read, Write};
        let listener = match std::net::TcpListener::bind(("127.0.0.1", port)) {
            Ok(l) => l,
            Err(e) => {
                *self.0.listening.lock() = Some(Err(crate::tr!("端口 {port} 用不了:{e}", "Port {port} is unavailable: {e}")));
                return;
            }
        };
        *self.0.listening.lock() = Some(Ok(port));
        let mcp = self.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().filter_map(Result::ok) {
                let mcp = mcp.clone();
                std::thread::spawn(move || {
                    let mut reader = BufReader::new(&stream);
                    let mut line = String::new();
                    if reader.read_line(&mut line).is_err() {
                        return;
                    }
                    let (mut len, mut auth, mut host) = (0usize, None::<String>, String::new());
                    let mut h = String::new();
                    while reader.read_line(&mut h).is_ok_and(|n| n > 2) {
                        if let Some((k, v)) = h.split_once(':') {
                            let v = v.trim().to_owned();
                            match k.to_ascii_lowercase().as_str() {
                                "content-length" => len = v.parse().unwrap_or(0),
                                "authorization" => auth = Some(v),
                                "host" => host = v,
                                _ => {}
                            }
                        }
                        h.clear();
                    }
                    let mut parts = line.split_whitespace();
                    let (method, target) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
                    let host_ok = host == format!("127.0.0.1:{port}") || host == format!("localhost:{port}");
                    let (status, body) = if !host_ok || target.split('?').next() != Some("/mcp") {
                        (404, None)
                    } else if method != "POST" {
                        // 不推流(GET 开 SSE 的那条路不支持),规范里这样回就行
                        (405, None)
                    } else {
                        let mut buf = vec![0; len.min(16 * 1024 * 1024)];
                        if reader.read_exact(&mut buf).is_err() {
                            return;
                        }
                        mcp.handle_http(auth.as_deref(), &buf)
                    };
                    let reason = match status {
                        200 => "OK",
                        202 => "Accepted",
                        400 => "Bad Request",
                        401 => "Unauthorized",
                        405 => "Method Not Allowed",
                        _ => "Not Found",
                    };
                    let body = body.unwrap_or_default();
                    let head = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let mut out = &stream;
                    let _ = out.write_all(head.as_bytes());
                    let _ = out.write_all(body.as_bytes());
                });
            }
        });
    }
}

/// 工具结果给 AI 看:字符串原样,别的转成 JSON 文本
fn as_text(v: &Value) -> String {
    v.as_str().map_or_else(|| serde_json::to_string_pretty(v).unwrap_or_default(), str::to_owned)
}

fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn tools() -> Value {
    let obj = |props: Value, required: &[&str]| json!({ "type": "object", "properties": props, "required": required });
    json!([
        {
            "name": "list_projects",
            "description": "List the projects in Kelpad's sidebar (name, absolute path, whether it is the one shown).",
            "inputSchema": obj(json!({}), &[]),
        },
        {
            "name": "open_project",
            "description": "Add a folder to Kelpad's project list (if it isn't there yet) and switch the window to it.",
            "inputSchema": obj(json!({ "path": { "type": "string", "description": "Absolute folder path" } }), &["path"]),
        },
        {
            "name": "open_file",
            "description": "Show a file to the user in Kelpad's code popup, optionally scrolled to a line. The file must be inside one of the open projects.",
            "inputSchema": obj(json!({
                "path": { "type": "string", "description": "Absolute file path" },
                "line": { "type": "integer", "description": "1-based line to jump to" }
            }), &["path"]),
        },
        {
            "name": "list_terminals",
            "description": "List terminal tabs of all projects: id, project path, title, whether you opened it (byYou) and whether it has exited.",
            "inputSchema": obj(json!({}), &[]),
        },
        {
            "name": "new_terminal",
            "description": "Open a new terminal tab in a project (added to Kelpad if needed) and optionally run a command in it, e.g. \"claude\" to start an independent Claude Code session there, or a dev server. Returns the tab id. Does not switch the user's view away from what they are looking at.",
            "inputSchema": obj(json!({
                "project": { "type": "string", "description": "Absolute project folder path" },
                "command": { "type": "string", "description": "Command line to run once the shell is ready" },
                "title": { "type": "string", "description": "Tab label" }
            }), &["project"]),
        },
        {
            "name": "read_terminal",
            "description": "Read what a terminal tab currently shows: the last lines of its screen and scrollback as plain text (exactly what the user sees, including full-screen programs like Claude Code).",
            "inputSchema": obj(json!({
                "id": { "type": "integer" },
                "lines": { "type": "integer", "description": "How many lines from the bottom (default 60, max 2000)" }
            }), &["id"]),
        },
        {
            "name": "send_to_terminal",
            "description": "Type text into a terminal tab you opened with new_terminal, then press Enter unless enter is false. Use \"\\u0003\" for Ctrl+C. For Claude Code, send the task as the text.",
            "inputSchema": obj(json!({
                "id": { "type": "integer" },
                "text": { "type": "string" },
                "enter": { "type": "boolean", "description": "Press Enter after the text (default true)" }
            }), &["id", "text"]),
        },
        {
            "name": "set_terminal_status",
            "description": "Mark a terminal tab so the user sees progress at a glance: a colored dot on the tab and its project, plus a summary in the status bar. Use \"running\" while a task is in progress, \"done\" or \"error\" when it finishes (with a one-line message), \"none\" to clear. If you are an AI running inside a Kelpad terminal, your own tab id is in the environment variable KELPAD_TERMINAL_ID (run `echo $env:KELPAD_TERMINAL_ID` in PowerShell or `echo $KELPAD_TERMINAL_ID` in bash).",
            "inputSchema": obj(json!({
                "id": { "type": "integer" },
                "state": { "type": "string", "enum": ["running", "done", "error", "none"] },
                "message": { "type": "string", "description": "One short line, e.g. what finished or what failed" }
            }), &["id", "state"]),
        },
        {
            "name": "close_terminal",
            "description": "Close a terminal tab you opened with new_terminal (ends its process).",
            "inputSchema": obj(json!({ "id": { "type": "integer" } }), &["id"]),
        },
    ])
}
