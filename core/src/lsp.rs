//! 语言服务(LSP)客户端:打开某种语言的文件时才起对应的服务(kotlin-lsp、typescript-language-server……),
//! 每个项目每种服务一个进程;收到的报错(publishDiagnostics)转成事件推给界面。
//! 只用来看报错:Kelpad 不改文件,文件在外面被改了由界面通知这里同步(didChange + didSave)。

use crate::Emit;
use crate::proc;
use crate::settings;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, ChildStdout, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};
use std::thread;
use std::time::Duration;

struct Def {
    id: &'static str,
    label: &'static str,
    exts: &'static [&'static str],
    command: &'static str,
    /// `{workspace}` 换成这个项目在临时目录下的专属工作区(jdtls 要,免得往项目里写东西)
    args: &'static [&'static str],
}

const DEFS: &[Def] = &[
    Def { id: "kotlin", label: "kotlin-lsp", exts: &["kt", "kts"], command: "kotlin-lsp", args: &["--stdio"] },
    Def {
        id: "typescript",
        label: "typescript-language-server",
        exts: &["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"],
        command: "typescript-language-server",
        args: &["--stdio"],
    },
    Def { id: "rust", label: "rust-analyzer", exts: &["rs"], command: "rust-analyzer", args: &[] },
    Def { id: "java", label: "jdtls", exts: &["java"], command: "jdtls", args: &["-data", "{workspace}"] },
    Def { id: "python", label: "pyright", exts: &["py"], command: "pyright-langserver", args: &["--stdio"] },
    Def { id: "go", label: "gopls", exts: &["go"], command: "gopls", args: &[] },
];

fn language_id(ext: &str) -> &'static str {
    match ext {
        "kt" | "kts" => "kotlin",
        "tsx" => "typescriptreact",
        "ts" | "mts" | "cts" => "typescript",
        "jsx" => "javascriptreact",
        "js" | "mjs" | "cjs" => "javascript",
        "rs" => "rust",
        "java" => "java",
        "py" => "python",
        "go" => "go",
        _ => "plaintext",
    }
}

fn ext_of(path: &str) -> String {
    Path::new(path).extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase()
}

fn def_for(path: &str) -> Option<&'static Def> {
    let ext = ext_of(path);
    DEFS.iter().find(|d| d.exts.contains(&ext.as_str()))
}

fn key_of(def: &Def, root: &str) -> String {
    format!("{}|{}", def.id, root.to_lowercase())
}

/// `D:\a b\c.kt` → `file:///D:/a%20b/c.kt`
pub fn path_to_uri(path: &str) -> String {
    let mut out = String::from("file:///");
    for b in path.replace('\\', "/").trim_start_matches('/').bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' | b'/' | b':' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[derive(Clone, Serialize)]
pub struct ServerStatus {
    key: String,
    root: String,
    server: String,
    label: String,
    /// starting / ready / exited / missing(没装)/ disabled
    state: String,
    message: String,
    /// 进程号:重启后 key 不变,界面靠它分清报错是哪个进程报的(起不来的是 0)
    pid: u32,
}

struct Inner {
    ready: bool,
    queue: Vec<Value>,
    versions: HashMap<String, i32>,
    status: ServerStatus,
}

struct Server {
    key: String,
    root: String,
    stdin: Mutex<ChildStdin>,
    pid: u32,
    next_id: AtomicI64,
    inner: Mutex<Inner>,
    /// 标准错误的最后几行:退出时拿来告诉人为什么(比如「这个版本过期了」)
    stderr_tail: Mutex<VecDeque<String>>,
    /// 界面发出去、还在等回复的请求(跳转定义、悬停)
    pending: Mutex<HashMap<i64, std::sync::mpsc::Sender<Value>>>,
}

const STDERR_LINES: usize = 6;

const INIT_ID: i64 = 1;

impl Server {
    fn send(&self, msg: &Value) {
        let body = msg.to_string();
        let mut stdin = self.stdin.lock();
        let _ = write!(stdin, "Content-Length: {}\r\n\r\n{}", body.len(), body);
        let _ = stdin.flush();
    }

    /// 初始化完成前的通知先排队
    fn notify(&self, method: &str, params: Value) {
        let msg = json!({ "jsonrpc": "2.0", "method": method, "params": params });
        let mut inner = self.inner.lock();
        if !inner.ready {
            inner.queue.push(msg);
            return;
        }
        drop(inner);
        self.send(&msg);
    }

    fn set_status(&self, emit: &Emit, state: Option<&str>, message: Option<String>) {
        let status = {
            let mut inner = self.inner.lock();
            if let Some(s) = state {
                inner.status.state = s.to_owned();
            }
            if let Some(m) = message {
                inner.status.message = m;
            }
            inner.status.clone()
        };
        emit("lsp-status", serde_json::to_value(status).unwrap_or_default());
    }
}

/// 全部语言服务。克隆的是同一份(内部 Arc),读线程、等待线程各拿一份
#[derive(Clone)]
pub struct Lsps(Arc<LspsInner>);

struct LspsInner {
    servers: Mutex<HashMap<String, Arc<Server>>>,
    /// 起不来的(没装、被关掉),免得每打开一个文件都试一次
    failed: Mutex<HashMap<String, ServerStatus>>,
    /// 报错、状态往界面推
    emit: Emit,
    /// 设置文件所在目录(语言服务开关、启动命令覆盖)
    config_dir: PathBuf,
}

fn read_message(r: &mut BufReader<ChildStdout>) -> Option<Value> {
    let mut len: Option<usize> = None;
    loop {
        let mut line = String::new();
        if r.read_line(&mut line).ok()? == 0 {
            return None;
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some(v) = line.strip_prefix("Content-Length:") {
            len = v.trim().parse().ok();
        }
    }
    let mut buf = vec![0; len?];
    r.read_exact(&mut buf).ok()?;
    // 解析失败的一条跳过,不断开
    Some(serde_json::from_slice(&buf).unwrap_or(Value::Null))
}

fn handle(lsps: &Lsps, server: &Arc<Server>, msg: Value) {
    let emit = &lsps.0.emit;
    let method = msg.get("method").and_then(Value::as_str);
    let params = msg.get("params").cloned().unwrap_or(Value::Null);
    match (method, msg.get("id").cloned()) {
        // 服务端发来的请求必须回,不然有的服务会一直等
        (Some(m), Some(id)) => {
            let result = match m {
                "workspace/configuration" => {
                    let n = params.get("items").and_then(Value::as_array).map_or(0, Vec::len);
                    Value::Array(vec![Value::Null; n])
                }
                "workspace/workspaceFolders" => json!([{ "uri": path_to_uri(&server.root), "name": folder_name(&server.root) }]),
                _ => Value::Null,
            };
            server.send(&json!({ "jsonrpc": "2.0", "id": id, "result": result }));
        }
        (Some("textDocument/publishDiagnostics"), None) => {
            emit(
                "lsp-diagnostics",
                json!({ "server": server.key, "pid": server.pid, "uri": params["uri"], "diagnostics": params["diagnostics"] }),
            );
        }
        (Some("$/progress"), None) => {
            let v = &params["value"];
            let text = |k: &str| v.get(k).and_then(Value::as_str).unwrap_or_default().to_owned();
            let message = match v.get("kind").and_then(Value::as_str) {
                Some("begin") => [text("title"), text("message")].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(":"),
                Some("report") => text("message"),
                _ => String::new(),
            };
            server.set_status(emit, None, Some(message));
        }
        (Some("window/showMessage"), None) if params["type"] == 1 => {
            server.set_status(emit, None, params["message"].as_str().map(str::to_owned));
        }
        (None, Some(id)) if id == INIT_ID => {
            if let Some(err) = msg.get("error") {
                server.set_status(emit, Some("exited"), Some(crate::tr!("初始化失败:{err}", "Initialization failed: {err}")));
                return;
            }
            server.send(&json!({ "jsonrpc": "2.0", "method": "initialized", "params": {} }));
            let queued = {
                let mut inner = server.inner.lock();
                inner.ready = true;
                std::mem::take(&mut inner.queue)
            };
            for m in queued {
                server.send(&m);
            }
            server.set_status(emit, Some("ready"), Some(String::new()));
        }
        // 界面发的请求回来了
        (None, Some(id)) => {
            let waiting = id.as_i64().and_then(|n| server.pending.lock().remove(&n));
            if let Some(tx) = waiting {
                let _ = tx.send(msg);
            }
        }
        _ => {}
    }
}

fn folder_name(root: &str) -> String {
    Path::new(root).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| root.to_owned())
}

fn start(lsps: &Lsps, root: &str, def: &'static Def) -> Result<Arc<Server>, ServerStatus> {
    let key = key_of(def, root);
    let mut status = ServerStatus {
        key: key.clone(),
        root: root.to_owned(),
        server: def.id.to_owned(),
        label: def.label.to_owned(),
        state: "starting".into(),
        message: String::new(),
        pid: 0,
    };
    let settings = settings::load(&lsps.0.config_dir);
    let over = settings.language_servers.get(def.id).cloned().unwrap_or_default();
    if over.disabled {
        status.state = "disabled".into();
        status.message = crate::tr!("设置里关掉了", "Disabled in settings");
        return Err(status);
    }
    let command = over.command.unwrap_or_else(|| def.command.to_owned());
    let Some(exe) = proc::which(&command) else {
        status.state = "missing".into();
        status.message = crate::tr!(
            "没找到 {command},装好并放进 PATH 后点「重启」",
            "{command} not found; install it, add it to PATH, then click Restart"
        );
        return Err(status);
    };
    let mut hasher = DefaultHasher::new();
    root.to_lowercase().hash(&mut hasher);
    let workspace = std::env::temp_dir().join("kelpad-lsp").join(format!("{}-{:x}", def.id, hasher.finish()));
    let args: Vec<String> = over
        .args
        .unwrap_or_else(|| def.args.iter().map(|s| s.to_string()).collect())
        .into_iter()
        .map(|a| a.replace("{workspace}", &workspace.to_string_lossy()))
        .collect();

    let mut cmd = proc::hidden(&exe);
    cmd.args(&args).current_dir(root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| {
        let mut s = status.clone();
        s.state = "missing".into();
        let exe = exe.display();
        s.message = crate::tr!("启动 {exe} 失败:{e}", "Failed to start {exe}: {e}");
        s
    })?;
    let stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    status.pid = child.id();
    let server = Arc::new(Server {
        key: key.clone(),
        root: root.to_owned(),
        stdin: Mutex::new(stdin),
        pid: child.id(),
        next_id: AtomicI64::new(INIT_ID + 1),
        inner: Mutex::new(Inner { ready: false, queue: vec![], versions: HashMap::new(), status }),
        stderr_tail: Mutex::new(VecDeque::new()),
        pending: Mutex::new(HashMap::new()),
    });
    // 先登记再起线程:进程一启动就退出时,等待线程要能找到并摘掉它
    lsps.0.servers.lock().insert(key, server.clone());

    let reader_lsps = lsps.clone();
    let reader_server = server.clone();
    thread::spawn(move || {
        let mut r = BufReader::new(stdout);
        while let Some(msg) = read_message(&mut r) {
            handle(&reader_lsps, &reader_server, msg);
        }
    });

    // 标准错误一直读走(不读的话缓冲区满了服务会卡住),只留最后几行
    let err_server = server.clone();
    thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let line = line.trim().to_owned();
            if line.is_empty() {
                continue;
            }
            let mut tail = err_server.stderr_tail.lock();
            if tail.len() == STDERR_LINES {
                tail.pop_front();
            }
            tail.push_back(line);
        }
    });

    let waiter_lsps = lsps.clone();
    let waiter_server = server.clone();
    thread::spawn(move || {
        let code = child.wait().ok().and_then(|s| s.code());
        let mut servers = waiter_lsps.0.servers.lock();
        // 只摘自己:重启后同一个 key 可能已经是新进程
        if servers.get(&waiter_server.key).is_some_and(|s| Arc::ptr_eq(s, &waiter_server)) {
            servers.remove(&waiter_server.key);
        }
        drop(servers);
        // 等标准错误读完最后几行
        thread::sleep(Duration::from_millis(200));
        let mut msg = code.map_or_else(|| crate::tr!("已停止", "Stopped"), |c| crate::tr!("已退出(代码 {c})", "Exited (code {c})"));
        if code.is_some_and(|c| c != 0) {
            let tail: Vec<String> = waiter_server.stderr_tail.lock().iter().cloned().collect();
            if !tail.is_empty() {
                msg = format!("{msg}:{}", tail.join(" "));
            }
        }
        waiter_server.set_status(&waiter_lsps.0.emit, Some("exited"), Some(msg));
    });

    server.send(&json!({
        "jsonrpc": "2.0",
        "id": INIT_ID,
        "method": "initialize",
        "params": {
            "processId": std::process::id(),
            "clientInfo": { "name": "Kelpad" },
            "rootUri": path_to_uri(root),
            "rootPath": root,
            "workspaceFolders": [{ "uri": path_to_uri(root), "name": folder_name(root) }],
            "capabilities": {
                "textDocument": {
                    "synchronization": { "didSave": true, "dynamicRegistration": false },
                    "publishDiagnostics": { "relatedInformation": false },
                    "hover": { "contentFormat": ["markdown", "plaintext"] },
                    "definition": { "linkSupport": true }
                },
                "workspace": { "configuration": true, "workspaceFolders": true },
                "window": { "workDoneProgress": true }
            }
        }
    }));
    server.set_status(&lsps.0.emit, Some("starting"), Some(crate::tr!("启动中", "Starting")));
    Ok(server)
}

impl Lsps {
    pub fn new(emit: Emit, config_dir: PathBuf) -> Self {
        Self(Arc::new(LspsInner {
            servers: Mutex::new(HashMap::new()),
            failed: Mutex::new(HashMap::new()),
            emit,
            config_dir,
        }))
    }

    fn server_for(&self, root: &str, path: &str, create: bool) -> Option<Arc<Server>> {
        if settings::load(&self.0.config_dir).lsp_enabled == Some(false) {
            return None;
        }
        let def = def_for(path)?;
        let key = key_of(def, root);
        if let Some(s) = self.0.servers.lock().get(&key) {
            return Some(s.clone());
        }
        if !create || self.0.failed.lock().contains_key(&key) {
            return None;
        }
        match start(self, root, def) {
            Ok(s) => Some(s),
            Err(status) => {
                (self.0.emit)("lsp-status", serde_json::to_value(&status).unwrap_or_default());
                self.0.failed.lock().insert(key, status);
                None
            }
        }
    }

    /// 打开文件时调。返回值:这个文件有没有语言服务在管
    pub fn open(&self, root: &str, path: &str, text: &str) -> bool {
        let Some(server) = self.server_for(root, path, true) else {
            return false;
        };
        let uri = path_to_uri(path);
        server.inner.lock().versions.insert(uri.clone(), 1);
        server.notify(
            "textDocument/didOpen",
            json!({ "textDocument": { "uri": uri, "languageId": language_id(&ext_of(path)), "version": 1, "text": text } }),
        );
        true
    }

    /// 文件在外面被改了(界面重读之后调)
    pub fn change(&self, root: &str, path: &str, text: &str) {
        let Some(server) = self.server_for(root, path, false) else {
            return;
        };
        let uri = path_to_uri(path);
        let version = {
            let mut inner = server.inner.lock();
            let Some(v) = inner.versions.get_mut(&uri) else {
                return;
            };
            *v += 1;
            *v
        };
        server.notify(
            "textDocument/didChange",
            json!({ "textDocument": { "uri": uri, "version": version }, "contentChanges": [{ "text": text }] }),
        );
        // 已经在磁盘上了,告诉它「保存过」:rust-analyzer 这类保存时才跑完整检查
        server.notify("textDocument/didSave", json!({ "textDocument": { "uri": uri } }));
    }

    pub fn close(&self, root: &str, path: &str) {
        let Some(server) = self.server_for(root, path, false) else {
            return;
        };
        let uri = path_to_uri(path);
        if server.inner.lock().versions.remove(&uri).is_none() {
            return;
        }
        server.notify("textDocument/didClose", json!({ "textDocument": { "uri": uri } }));
    }

    /// 对文件某个位置发请求(textDocument/definition、textDocument/hover),最多等 8 秒;
    /// 行列从 0 开始、列按 UTF-16 算。会阻塞,调用方放到阻塞线程上跑
    pub fn request(&self, root: &str, path: &str, method: &str, line: u32, character: u32) -> Result<Value, String> {
        let server = self
            .server_for(root, path, false)
            .ok_or_else(|| crate::tr!("这个文件没有语言服务", "No language server for this file"))?;
        if !server.inner.lock().ready {
            return Err(crate::tr!("语言服务还在启动", "The language server is still starting"));
        }
        let id = server.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = std::sync::mpsc::channel();
        server.pending.lock().insert(id, tx);
        server.send(&json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": { "textDocument": { "uri": path_to_uri(path) }, "position": { "line": line, "character": character } }
        }));
        let waited = rx
            .recv_timeout(Duration::from_secs(8))
            .map_err(|_| crate::tr!("语言服务没有回应", "The language server didn't respond"));
        server.pending.lock().remove(&id);
        let msg = waited?;
        if let Some(err) = msg.get("error") {
            return Err(err["message"].as_str().unwrap_or("error").to_owned());
        }
        Ok(msg.get("result").cloned().unwrap_or(Value::Null))
    }

    pub fn list(&self) -> Vec<ServerStatus> {
        let mut list: Vec<ServerStatus> = self.0.servers.lock().values().map(|s| s.inner.lock().status.clone()).collect();
        list.extend(self.0.failed.lock().values().cloned());
        list
    }

    /// 停掉一个语言服务;也清掉「起不来」的记录,下次打开文件重新试
    pub fn stop(&self, key: &str) {
        self.0.failed.lock().remove(key);
        let server = self.0.servers.lock().remove(key);
        if let Some(s) = server {
            stop(&s);
        }
    }

    /// 项目从列表里移除时,停掉它的全部语言服务
    pub fn stop_root(&self, root: &str) {
        let root = root.to_lowercase();
        self.0.failed.lock().retain(|_, s| s.root.to_lowercase() != root);
        let removed: Vec<Arc<Server>> = {
            let mut servers = self.0.servers.lock();
            let keys: Vec<String> = servers.values().filter(|s| s.root.to_lowercase() == root).map(|s| s.key.clone()).collect();
            keys.iter().filter_map(|k| servers.remove(k)).collect()
        };
        for s in &removed {
            stop(s);
        }
    }

    /// 退出程序时直接结束全部语言服务
    pub fn kill_all(&self) {
        for s in self.0.servers.lock().values() {
            proc::kill_tree(s.pid);
        }
    }
}

fn stop(server: &Arc<Server>) {
    let id = server.next_id.fetch_add(1, Ordering::SeqCst);
    server.send(&json!({ "jsonrpc": "2.0", "id": id, "method": "shutdown" }));
    server.send(&json!({ "jsonrpc": "2.0", "method": "exit" }));
    let pid = server.pid;
    // 给它一点时间自己退,还在就连子进程一起结束
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(1500));
        proc::kill_tree(pid);
    });
}
