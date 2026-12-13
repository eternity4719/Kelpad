//! HTML 预览:把项目文件夹当网站根目录,像 GitHub Pages 那样按网址找文件,
//! 页面里的相对路径(css/a.css、../img/x.png)和以 / 开头的路径都按网站规矩解析。
//! 预览走单独一个端口的小服务(桌面版只听本机、随机端口;网页版固定端口,默认 8081)。
//! 网址里带一串随机口令,别的网页、别的程序猜不到,读不了项目里的文件。

use parking_lot::Mutex;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

#[derive(Default, Clone)]
pub struct Previews(Arc<Mutex<HashMap<String, PathBuf>>>);

impl Previews {
    /// 这个项目的口令(同一个项目一直用同一个,预览页之间的链接才通)
    pub fn token_for(&self, root: &str) -> String {
        let root = PathBuf::from(root);
        let mut map = self.0.lock();
        if let Some((token, _)) = map.iter().find(|(_, r)| **r == root) {
            return token.clone();
        }
        let token = crate::secret::random_hex(16);
        map.insert(token.clone(), root);
        token
    }

    pub fn knows(&self, token: &str) -> bool {
        self.0.lock().contains_key(token)
    }

    /// 页面里以 / 开头的路径(`/css/a.css`)浏览器会拼到网站最顶上,丢了口令前缀。
    /// 从来源页(Referer,同源请求浏览器带完整网址)里认出口令,调用方把请求跳回 `<前缀><口令>/css/a.css`
    pub fn token_from_referer(&self, referer: &str) -> Option<String> {
        let path = referer.split_once("://").map_or(referer, |(_, rest)| rest.split_once('/').map_or("", |(_, p)| p));
        let map = self.0.lock();
        path.split('/').find(|seg| map.contains_key(*seg)).map(str::to_owned)
    }

    /// 处理一次预览请求,桌面版的本机小服务和网页版共用。
    /// url_path 是网址里口令后面那段(不带开头的 /,可能带 ?查询 和 %xx 编码)
    pub fn respond(&self, token: &str, url_path: &str) -> Reply {
        let clean = url_path.split(['?', '#']).next().unwrap_or_default();
        let Some(root) = self.0.lock().get(token).cloned() else {
            return Reply::not_found();
        };
        // 目录不带结尾斜杠时先跳到带斜杠的(GitHub Pages 也这样),不然 index.html 里的相对路径会少一层
        if !clean.is_empty() && !clean.ends_with('/') && Self::join(&root, clean).is_some_and(|p| p.is_dir()) {
            let name = clean.rsplit('/').next().unwrap_or_default();
            let query = &url_path[clean.len()..];
            return Reply { status: 301, location: Some(format!("{name}/{query}")), ..Reply::not_found() };
        }
        let Some(file) = self.resolve(&root, clean) else {
            return Reply::not_found();
        };
        match std::fs::read(&file) {
            Ok(body) => Reply { status: 200, content_type: content_type(&file), location: None, body },
            Err(_) => Reply::not_found(),
        }
    }

    /// 网址路径拼到项目目录上;带 ..、盘符、根目录这种往外走的一律不给
    fn join(root: &Path, url_path: &str) -> Option<PathBuf> {
        let decoded = percent_decode(url_path);
        let mut path = root.to_path_buf();
        for part in decoded.split('/') {
            // 一段里只许有一个普通的名字:`%5C` 解出来的反斜杠在 Windows 上也是分隔符,`x\..\..` 会拆成好几段混进 ..
            let mut comps = Path::new(part).components();
            match (comps.next(), comps.next()) {
                (None, _) | (Some(Component::CurDir), None) => {}
                (Some(Component::Normal(p)), None) => path.push(p),
                _ => return None,
            }
        }
        Some(path)
    }

    /// 目录找 index.html;没有扩展名、文件又不存在时试 `.html`(GitHub Pages 的写法);跳出项目目录的一律不给
    fn resolve(&self, root: &Path, url_path: &str) -> Option<PathBuf> {
        let mut path = Self::join(root, url_path)?;
        if path.is_dir() {
            path.push("index.html");
        }
        if !path.exists() && path.extension().is_none() {
            path.set_extension("html");
        }
        // 符号链接指到项目外面的也不给
        let real = path.canonicalize().ok()?;
        let real_root = root.canonicalize().ok()?;
        (real.starts_with(&real_root) && real.is_file()).then_some(real)
    }
}

pub struct Reply {
    pub status: u16,
    pub content_type: String,
    /// 301 跳转的目标(相对当前网址)
    pub location: Option<String>,
    pub body: Vec<u8>,
}

impl Reply {
    fn not_found() -> Self {
        Reply { status: 404, content_type: "text/plain; charset=utf-8".into(), location: None, body: b"404 Not Found".to_vec() }
    }
}

/// 起一个只给预览用的小服务,返回端口。它和 Kelpad 自己不同源(端口不同),
/// 预览的页面能正常当网站跑(iframe 给 allow-same-origin,浏览器才带完整 Referer、以 / 开头的路径才认得出来),
/// 又碰不到 Kelpad 的接口。只认 GET/HEAD,网址形如 `/<口令>/<路径>`;连接处理、超时、大小上限在 http.rs。
/// - 桌面版 `port = None`:只听 127.0.0.1、随便挑个空端口,还核对 Host(防 DNS 重绑定:别的网站把自己的域名解析到 127.0.0.1 来读文件)
/// - 网页版 `port = Some(n)`:听所有网卡的这个端口(Docker 映射出去),浏览器用什么地址访问都行,口令就是凭据
pub fn serve(previews: Previews, port: Option<u16>) -> std::io::Result<u16> {
    let listener = match port {
        None => std::net::TcpListener::bind("127.0.0.1:0")?,
        Some(p) => std::net::TcpListener::bind(("0.0.0.0", p))?,
    };
    let port_num = listener.local_addr()?.port();
    let local_host = port.is_none().then(|| format!("127.0.0.1:{port_num}"));
    crate::http::serve(listener, |_| 0, move |req| {
        let target = req.target.as_str();
        let host_ok = local_host.as_deref().is_none_or(|h| req.header("host") == Some(h));
        if !host_ok || !(req.method == "GET" || req.method == "HEAD") {
            return to_response(Reply::not_found());
        }
        let (token, rest) = target.trim_start_matches('/').split_once('/').unwrap_or((target.trim_start_matches('/'), ""));
        let reply = if !previews.knows(token)
            && let Some(t) = previews.token_from_referer(req.header("referer").unwrap_or_default())
        {
            // 以 / 开头的路径:跳回口令前缀下
            Reply { status: 307, location: Some(format!("/{t}{target}")), ..Reply::not_found() }
        } else {
            previews.respond(token, rest)
        };
        to_response(reply)
    });
    Ok(port_num)
}

fn to_response(reply: Reply) -> crate::http::Response {
    let mut res = crate::http::Response::new(reply.status, &reply.content_type, reply.body);
    res.headers.push(("Cache-Control".into(), "no-store".into()));
    if let Some(loc) = reply.location {
        res.headers.push(("Location".into(), loc));
    }
    res
}

/// 项目里的文件 → 网址里口令后面那段(正斜杠、中文和空格做 %xx 编码)
pub fn url_path(root: &str, file: &str) -> String {
    let rel = Path::new(file).strip_prefix(root).unwrap_or(Path::new(file));
    rel.components()
        .filter_map(|c| match c {
            Component::Normal(p) => Some(percent_encode(&p.to_string_lossy())),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

/// 按扩展名给 Content-Type;文本类都按 UTF-8
pub fn content_type(path: &Path) -> String {
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    if mime.type_() == mime_guess::mime::TEXT || mime.subtype() == "javascript" || mime.subtype() == "json" {
        return format!("{mime}; charset=utf-8");
    }
    mime.to_string()
}

fn percent_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = bytes.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok());
        if bytes[i] == b'%' && let Some(b) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
            out.push(b);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
