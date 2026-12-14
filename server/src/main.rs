//! Kelpad 网页版(Docker 版):和桌面版同一套内核(kelpad-core),界面编在程序里,浏览器打开就能用。
//!
//! 环境变量:
//! - `KELPAD_PASSWORD`(必填,至少 8 位):网页登录密码。网页版能开终端、跑任意命令,没设就不启动
//! - `KELPAD_PORT`:端口,默认 8080
//! - `KELPAD_PREVIEW_PORT`:HTML 预览用的端口,默认 8081(和界面分开,预览页的脚本才碰不到 Kelpad)
//! - `KELPAD_DATA`:设置、界面状态存哪,默认 ./data,Docker 镜像里是 /data
//! - `KELPAD_WORKSPACE`:打开项目时文件夹选择框从哪开始,默认当前目录,Docker 镜像里是 /workspace
//! - `KELPAD_LOG`:日志级别,写法同 RUST_LOG

mod auth;
mod ws;

use crate::auth::Auth;
use axum::extract::{Path, Query, State, WebSocketUpgrade};
use axum::http::{HeaderMap, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use kelpad_core::commands::Core;
use rust_embed::RustEmbed;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::broadcast;
use tracing::{error, info};

/// 界面:app 目录 npm run build 出来的 dist,编进程序里
#[derive(RustEmbed)]
#[folder = "../app/dist"]
struct Assets;

fn version() -> String {
    let conf: Value = serde_json::from_str(include_str!("../../app/src-tauri/tauri.conf.json")).unwrap_or_default();
    conf["version"].as_str().unwrap_or("0.0.0").to_owned()
}

pub struct App {
    core: Core,
    auth: Auth,
    /// 要推给所有开着的网页的事件(MCP 调用,已经转成要发的 JSON 文本)
    events: broadcast::Sender<String>,
    workspace: String,
    preview_port: u16,
}

#[tokio::main]
async fn main() {
    let filter = tracing_subscriber::EnvFilter::try_from_env("KELPAD_LOG").unwrap_or_else(|_| "info".into());
    tracing_subscriber::fmt().with_env_filter(filter).init();

    let password = std::env::var("KELPAD_PASSWORD").unwrap_or_default();
    if password.chars().count() < 8 {
        error!("没有设置网页登录密码:启动时加上环境变量 KELPAD_PASSWORD(至少 8 位)。网页版能开终端,不设密码谁连上都能操作这台机器");
        std::process::exit(1);
    }
    let port: u16 = std::env::var("KELPAD_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);
    let data = PathBuf::from(std::env::var("KELPAD_DATA").unwrap_or_else(|_| "data".into()));
    let _ = std::fs::create_dir_all(&data);
    let workspace = std::env::var("KELPAD_WORKSPACE")
        .ok()
        .or_else(|| std::env::current_dir().ok().map(|d| d.to_string_lossy().into_owned()))
        .unwrap_or_else(|| "/".into());

    let (events, _) = broadcast::channel::<String>(1024);
    let tx = events.clone();
    // 网页版不分窗口:事件发给所有网页,MCP 调用由正在看的那个页面做(见 useMcp)
    let emit: kelpad_core::Emit = Arc::new(move |_target, name, payload| {
        let _ = tx.send(json!({ "type": "event", "name": name, "payload": payload }).to_string());
    });
    // HTML 预览单独一个端口(和界面不同源,预览页的脚本碰不到 Kelpad 的接口);
    // 网址前缀只给路径,主机名由网页按浏览器当前访问的地址拼
    let preview_port: u16 = std::env::var("KELPAD_PREVIEW_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8081);
    let core = Core::new(emit, data.clone(), "/".into());
    if let Err(e) = kelpad_core::preview::serve(core.previews.clone(), Some(preview_port)) {
        error!("HTML 预览的端口 {preview_port} 用不了:{e}(其他功能照常)");
    }
    info!("Kelpad 网页版 {},数据目录 {},工作目录 {workspace}", version(), data.display());
    let app = Arc::new(App { core, auth: Auth::new(password), events, workspace, preview_port });

    let router = Router::new()
        .route("/api/session", get(session))
        .route("/api/login", post(login))
        .route("/api/logout", post(logout))
        .route("/api/call/{cmd}", post(call))
        .route("/api/file", get(file))
        .route("/api/ws", get(websocket))
        .route("/mcp", post(mcp).get(mcp_get))
        .fallback(asset)
        .with_state(app.clone());

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(e) => {
            error!("端口 {port} 用不了:{e}");
            std::process::exit(1);
        }
    };
    info!("网页界面:http://<这台机器的地址>:{port}");
    if let Err(e) = axum::serve(listener, router).with_graceful_shutdown(shutdown_signal()).await {
        error!("网页服务出错:{e}");
    }
}

/// Ctrl+C 或者 docker stop 发的 SIGTERM
async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {}
        _ = term => {}
    }
}

fn unauthorized() -> Response {
    (StatusCode::UNAUTHORIZED, Json(Value::String("not logged in".into()))).into_response()
}

/// 界面打开时先问:登录没有、文件夹选择框从哪开始、路径分隔符(服务器是 Linux 就是 /)
async fn session(State(app): State<Arc<App>>, headers: HeaderMap) -> Json<Value> {
    Json(json!({
        "loggedIn": app.auth.check(&headers),
        "workspace": app.workspace,
        "sep": std::path::MAIN_SEPARATOR.to_string(),
        "version": version(),
        "previewPort": app.preview_port,
    }))
}

async fn login(State(app): State<Arc<App>>, Json(body): Json<Value>) -> Response {
    let password = body["password"].as_str().unwrap_or_default();
    match app.auth.login(password).await {
        Some(cookie) => (StatusCode::OK, [(header::SET_COOKIE, cookie)], Json(Value::Null)).into_response(),
        None => (StatusCode::UNAUTHORIZED, Json(Value::String("wrong password".into()))).into_response(),
    }
}

async fn logout(State(app): State<Arc<App>>, headers: HeaderMap) -> Response {
    let cookie = app.auth.logout(&headers);
    (StatusCode::OK, [(header::SET_COOKIE, cookie)], Json(Value::Null)).into_response()
}

/// 界面调后端:命令表和桌面版是同一份(kelpad_core::commands)
async fn call(State(app): State<Arc<App>>, Path(cmd): Path<String>, headers: HeaderMap, body: Option<Json<Value>>) -> Response {
    if !app.auth.check(&headers) {
        return unauthorized();
    }
    let args = body.map(|Json(v)| v).unwrap_or(Value::Null);
    let core = app.core.clone();
    match tokio::task::spawn_blocking(move || core.call(&cmd, args)).await {
        Ok(Ok(v)) => Json(v).into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(Value::String(e))).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(Value::String(e.to_string()))).into_response(),
    }
}

/// 图片预览、Markdown 里的本地图片:`/api/file?path=<绝对路径>`
async fn file(State(app): State<Arc<App>>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Response {
    if !app.auth.check(&headers) {
        return unauthorized();
    }
    let Some(path) = q.get("path").map(PathBuf::from) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    match tokio::fs::read(&path).await {
        Ok(bytes) => ([(header::CONTENT_TYPE, kelpad_core::preview::content_type(&path))], bytes).into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn websocket(State(app): State<Arc<App>>, headers: HeaderMap, upgrade: WebSocketUpgrade) -> Response {
    if !app.auth.check(&headers) || !auth::same_origin(&headers) {
        return unauthorized();
    }
    upgrade.on_upgrade(move |socket| ws::serve(app, socket))
}

/// MCP(给 Claude Code 这些 AI 用):核对的是 MCP 口令(设置里能看到),不是登录 Cookie。
/// 动作由开着的网页去做,一个网页都没开就会超时
async fn mcp(State(app): State<Arc<App>>, headers: HeaderMap, body: axum::body::Bytes) -> Response {
    let auth = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).map(str::to_owned);
    let mcp = app.core.mcp.clone();
    let Ok((status, reply)) = tokio::task::spawn_blocking(move || mcp.handle_http(auth.as_deref(), &body)).await else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let status = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    match reply {
        Some(json) => (status, [(header::CONTENT_TYPE, "application/json")], json).into_response(),
        None => status.into_response(),
    }
}

/// 不推流(GET 开 SSE 那条路不支持),按规范回 405
async fn mcp_get() -> StatusCode {
    StatusCode::METHOD_NOT_ALLOWED
}

/// 界面的静态文件;找不到的路径都给 index.html
async fn asset(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let (path, file) = match Assets::get(path).filter(|_| !path.is_empty()) {
        Some(f) => (path, f),
        None => match Assets::get("index.html") {
            Some(f) => ("index.html", f),
            None => return (StatusCode::NOT_FOUND, "界面没编进程序:先在 app 目录 npm run build 再编译").into_response(),
        },
    };
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    // 带哈希的打包文件永久缓存;index.html 每次都要新的(换版本后能拿到新文件名)
    let cache = if path.starts_with("assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
    ([(header::CONTENT_TYPE, mime.as_ref().to_owned()), (header::CACHE_CONTROL, cache.to_owned())], file.data).into_response()
}
