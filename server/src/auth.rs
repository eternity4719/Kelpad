//! 网页登录:密码对了发一个随机会话令牌放进 Cookie(HttpOnly,浏览器脚本读不到),之后每个请求都核对它。
//! 令牌只记在内存里,程序重启要重新登录。所有登录排队一个一个核对,输错停 1 秒再放下一个:
//! 同时发一千个请求也只能每秒试一个密码(各等各的 1 秒的话,并发就绕过去了)。

use axum::http::{HeaderMap, header};
use kelpad_core::secret;
use parking_lot::Mutex;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const COOKIE: &str = "kelpad_session";
/// 登录保持 30 天
const MAX_AGE_SECS: u64 = 30 * 24 * 3600;

pub struct Auth {
    password: String,
    /// 令牌 → 什么时候过期
    sessions: Mutex<HashMap<String, Instant>>,
    /// 登录排队用的锁:输错时拿着它睡 1 秒
    attempts: tokio::sync::Mutex<()>,
}

impl Auth {
    pub fn new(password: String) -> Self {
        Self { password, sessions: Mutex::new(HashMap::new()), attempts: tokio::sync::Mutex::new(()) }
    }

    /// 密码对了返回要设置的 Cookie
    pub async fn login(&self, password: &str) -> Option<String> {
        let _turn = self.attempts.lock().await;
        if !secret::same(password.as_bytes(), self.password.as_bytes()) {
            tokio::time::sleep(Duration::from_secs(1)).await;
            return None;
        }
        let token = secret::random_hex(32);
        let mut sessions = self.sessions.lock();
        sessions.retain(|_, at| *at > Instant::now());
        sessions.insert(token.clone(), Instant::now() + Duration::from_secs(MAX_AGE_SECS));
        Some(format!("{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={MAX_AGE_SECS}"))
    }

    /// 退出登录:作废这个令牌,返回清掉 Cookie 的设置
    pub fn logout(&self, headers: &HeaderMap) -> String {
        if let Some(token) = token(headers) {
            self.sessions.lock().remove(&token);
        }
        format!("{COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0")
    }

    pub fn check(&self, headers: &HeaderMap) -> bool {
        let Some(token) = token(headers) else {
            return false;
        };
        self.sessions.lock().get(&token).is_some_and(|at| *at > Instant::now())
    }
}

fn token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .find_map(|kv| kv.trim().strip_prefix(&format!("{COOKIE}=")).map(str::to_owned))
}

/// WebSocket 只认本站页面发起的(Origin 的主机和 Host 一致),别的网站借着登录 Cookie 连不进来
pub fn same_origin(headers: &HeaderMap) -> bool {
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    match (host, origin) {
        (Some(h), Some(o)) => o.split_once("://").is_some_and(|(_, rest)| rest.trim_end_matches('/') == h),
        // 没带 Origin 的不是浏览器发的,Cookie 照样要核对
        (_, None) => true,
        _ => false,
    }
}
