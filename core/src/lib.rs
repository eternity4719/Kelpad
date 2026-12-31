//! Kelpad 内核:桌面版(Tauri)和网页版(server)共用。这里不碰任何界面框架,
//! 要推给界面的东西(MCP 调用、终端输出)走调用方给的回调。

pub mod commands;
pub mod definitions;
pub mod files;
pub mod http;
pub mod git;
pub mod i18n;
pub mod mcp;
pub mod preview;
pub mod proc;
pub mod pty;
pub mod secret;
pub mod settings;
pub mod statusline;
pub mod windows;

use std::sync::Arc;

/// 往界面推一个事件:发给哪个窗口(None = 全部)、事件名、内容。
/// 桌面版转成 Tauri 事件;网页版发到 WebSocket,不分窗口(每个网页自己判断要不要管)
pub type Emit = Arc<dyn Fn(Option<&str>, &str, serde_json::Value) + Send + Sync>;
