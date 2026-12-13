//! 极简的 HTTP/1.1 服务:HTML 预览(preview.rs)和桌面版 MCP(mcp.rs)共用。
//! 每个连接一个线程,处理完一个请求就关。只认请求行 + 请求头 + 按 Content-Length 的请求体,
//! 不支持分块、长连接;超时和大小都有上限,慢慢灌、发大包都拖不垮(网页版的预览端口是对外开着的)。

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;

/// 读请求(含请求体)最多等这么久,没发完就断开
const READ_TIMEOUT: Duration = Duration::from_secs(10);
/// 请求行 + 请求头加起来的上限
const MAX_HEAD: u64 = 16 * 1024;
/// 同时处理的连接上限,再多的直接断开(每个连接一个线程)
const MAX_CONNECTIONS: usize = 64;

pub struct Request {
    pub method: String,
    /// 请求行里的路径(带查询串)
    pub target: String,
    /// 请求头,名字是小写
    pub headers: Vec<(String, String)>,
    /// 请求体:由 `read_body` 决定读不读,不读就是空的
    pub body: Vec<u8>,
}

impl Request {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }
}

pub struct Response {
    pub status: u16,
    pub content_type: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Response {
    pub fn new(status: u16, content_type: &str, body: Vec<u8>) -> Self {
        Self { status, content_type: content_type.to_owned(), headers: vec![], body }
    }

    pub fn empty(status: u16) -> Self {
        Self::new(status, "text/plain; charset=utf-8", vec![])
    }
}

/// 起服务:`read_body(请求头)` 返回请求体最多读多少字节(0 = 不读,比如没带口令就别分配内存),
/// `handle(请求)` 给回应。`head_only` 为真的 HEAD 请求只回响应头
pub fn serve<B, H>(listener: TcpListener, read_body: B, handle: H)
where
    B: Fn(&Request) -> usize + Send + Sync + 'static,
    H: Fn(&Request) -> Response + Send + Sync + 'static,
{
    let handlers = std::sync::Arc::new((read_body, handle));
    let active = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
    std::thread::spawn(move || {
        for stream in listener.incoming().filter_map(Result::ok) {
            if active.load(std::sync::atomic::Ordering::SeqCst) >= MAX_CONNECTIONS {
                continue; // stream 在这里被丢掉 = 断开
            }
            active.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            let handlers = handlers.clone();
            let active = active.clone();
            std::thread::spawn(move || {
                let (read_body, handle) = &*handlers;
                if let Some(req) = read_request(&stream, read_body) {
                    let head_only = req.method == "HEAD";
                    write_response(&stream, &handle(&req), head_only);
                }
                active.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
            });
        }
    });
}

fn read_request(stream: &TcpStream, read_body: &dyn Fn(&Request) -> usize) -> Option<Request> {
    stream.set_read_timeout(Some(READ_TIMEOUT)).ok()?;
    let mut reader = BufReader::new(stream);
    // 请求头整体限长:每行只许读剩下的额度,一直不发换行、一直灌请求头的读到上限就当坏请求断开
    let mut budget = MAX_HEAD;
    let mut next_line = |reader: &mut BufReader<&TcpStream>| -> Option<String> {
        let mut line = String::new();
        let n = reader.by_ref().take(budget).read_line(&mut line).ok()? as u64;
        budget = budget.checked_sub(n)?;
        // 读到 0 字节(断开)或者没读到换行(超长)都不要了
        line.ends_with('\n').then_some(line)
    };
    let first = next_line(&mut reader)?;
    let mut parts = first.split_whitespace();
    let (method, target) = (parts.next()?.to_owned(), parts.next()?.to_owned());
    let mut headers = Vec::new();
    loop {
        let line = next_line(&mut reader)?;
        let h = line.trim_end();
        if h.is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.push((k.trim().to_ascii_lowercase(), v.trim().to_owned()));
        }
    }
    let mut req = Request { method, target, headers, body: vec![] };
    let len: usize = req.header("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    // 先看头决定读不读体(没带口令的不分配内存),超过上限的整个不要
    let allowed = read_body(&req);
    if len > 0 && allowed > 0 {
        if len > allowed {
            return None;
        }
        // 接着从同一个 BufReader 读:头后面跟着的那部分体可能已经在它的缓冲里了
        let mut body = vec![0; len];
        reader.read_exact(&mut body).ok()?;
        req.body = body;
    }
    Some(req)
}

fn write_response(stream: &TcpStream, res: &Response, head_only: bool) {
    let reason = match res.status {
        200 => "OK",
        202 => "Accepted",
        301 => "Moved Permanently",
        307 => "Temporary Redirect",
        400 => "Bad Request",
        401 => "Unauthorized",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        _ => "Not Found",
    };
    let mut head = format!(
        "HTTP/1.1 {} {reason}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n",
        res.status,
        res.content_type,
        res.body.len()
    );
    for (k, v) in &res.headers {
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    head.push_str("\r\n");
    let mut out = stream;
    let _ = out.write_all(head.as_bytes());
    if !head_only {
        let _ = out.write_all(&res.body);
    }
}
