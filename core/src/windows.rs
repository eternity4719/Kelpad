//! 窗口:每个窗口管一组项目(桌面版能开好几个,网页版只有一个 `main`)。这里记两样:
//! 1. 每个窗口的界面状态(项目列表、打开的文件、面板尺寸,格式由前端 `lib/state.ts` 定),
//!    整份存在配置目录的 state.json(`{"version":2,"windows":[…]}`),下次启动按原样恢复所有窗口;
//! 2. 每个窗口现在有哪些项目、终端(界面同步过来的)、最后什么时候拿到焦点:MCP 的调用、
//!    「用 Kelpad 打开」的文件夹按它交给对应的窗口。

use parking_lot::Mutex;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[derive(Clone)]
pub struct Windows(Arc<Mutex<Inner>>);

struct Inner {
    path: PathBuf,
    /// 窗口 → 界面状态,按开的先后排(存盘、恢复都按这个顺序)
    states: Vec<(String, Value)>,
    info: HashMap<String, Info>,
    /// 焦点计数:越大越近
    clock: u64,
}

#[derive(Default)]
struct Info {
    /// 项目文件夹(比较用的写法,见 path_key)
    projects: Vec<String>,
    terminals: Vec<u32>,
    focused: u64,
}

/// 路径比较用的写法:分隔符统一成 `/`、去掉末尾的、Windows 上不分大小写
fn path_key(p: &str) -> String {
    let p = p.replace('\\', "/");
    let p = p.trim_end_matches('/');
    if cfg!(windows) { p.to_lowercase() } else { p.to_owned() }
}

impl Windows {
    /// 读上次存的。老版本存的是单独一份(不是数组),当成一个窗口
    pub fn new(config_dir: &Path) -> Self {
        let path = config_dir.join("state.json");
        let saved: Vec<Value> = match fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
            Some(Value::Object(o)) if o.get("windows").is_some_and(Value::is_array) => {
                o["windows"].as_array().cloned().unwrap_or_default()
            }
            Some(v @ Value::Object(_)) => vec![v],
            _ => Vec::new(),
        };
        // 第一份给主窗口,其余的按 w1、w2… 编号,启动时由桌面版一个个开出来
        let states = saved
            .into_iter()
            .enumerate()
            .map(|(i, v)| (if i == 0 { "main".to_owned() } else { format!("w{i}") }, v))
            .collect();
        Self(Arc::new(Mutex::new(Inner { path, states, info: HashMap::new(), clock: 0 })))
    }

    /// 上次关程序时除主窗口外还开着的窗口(启动时开出来)
    pub fn restored_extra(&self) -> Vec<String> {
        self.0.lock().states.iter().map(|(l, _)| l.clone()).filter(|l| l != "main").collect()
    }

    /// 新开窗口用的编号:w 后面接最小的没用过的数
    pub fn next_label(&self) -> String {
        let inner = self.0.lock();
        let used = |l: &str| inner.states.iter().any(|(x, _)| x == l) || inner.info.contains_key(l);
        (1..).map(|n| format!("w{n}")).find(|l| !used(l)).unwrap_or_default()
    }

    /// 窗口的界面状态,没存过返回 None
    pub fn load(&self, label: &str) -> Option<Value> {
        self.0.lock().states.iter().find(|(l, _)| l == label).map(|(_, v)| v.clone())
    }

    pub fn save(&self, label: &str, state: Value) -> Result<(), String> {
        let mut inner = self.0.lock();
        match inner.states.iter_mut().find(|(l, _)| l == label) {
            Some((_, v)) => *v = state,
            None => inner.states.push((label.to_owned(), state)),
        }
        inner.write()
    }

    /// 关掉一个窗口(程序没退出,只关了这一个):它的状态不再存,返回给调用方把项目还给别的窗口
    pub fn close(&self, label: &str) -> Option<Value> {
        let mut inner = self.0.lock();
        inner.info.remove(label);
        let i = inner.states.iter().position(|(l, _)| l == label)?;
        let (_, state) = inner.states.remove(i);
        let _ = inner.write();
        Some(state)
    }

    /// 窗口关了:不再把 MCP 调用、文件夹交给它(状态先留着,程序要是跟着退出就照样恢复)
    pub fn forget(&self, label: &str) {
        self.0.lock().info.remove(label);
    }

    /// 界面告诉后端:这个窗口现在有哪些项目、终端
    pub fn sync(&self, label: &str, projects: &[String], terminals: Vec<u32>) {
        let mut inner = self.0.lock();
        let info = inner.info.entry(label.to_owned()).or_default();
        info.projects = projects.iter().map(|p| path_key(p)).collect();
        info.terminals = terminals;
    }

    pub fn focus(&self, label: &str) {
        let mut inner = self.0.lock();
        inner.clock += 1;
        let now = inner.clock;
        inner.info.entry(label.to_owned()).or_default().focused = now;
    }

    /// 同步过项目和终端的窗口(网页版不同步,一个都没有)
    pub fn labels(&self) -> Vec<String> {
        self.0.lock().info.keys().cloned().collect()
    }

    /// 最近拿过焦点的窗口
    pub fn latest(&self) -> Option<String> {
        let inner = self.0.lock();
        inner.info.iter().max_by_key(|(_, i)| i.focused).map(|(l, _)| l.clone())
    }

    /// 哪个窗口开着这个终端
    pub fn owner_of_terminal(&self, id: u32) -> Option<String> {
        let inner = self.0.lock();
        inner.info.iter().find(|(_, i)| i.terminals.contains(&id)).map(|(l, _)| l.clone())
    }

    /// 哪个窗口的项目包含这个路径(项目套项目时取最里面那个)
    pub fn owner_of_path(&self, path: &str) -> Option<String> {
        let key = path_key(path);
        let inner = self.0.lock();
        inner
            .info
            .iter()
            .flat_map(|(l, i)| i.projects.iter().map(move |p| (l, p)))
            .filter(|(_, p)| key == **p || key.starts_with(&format!("{p}/")))
            .max_by_key(|(_, p)| p.len())
            .map(|(l, _)| l.clone())
    }
}

impl Inner {
    fn write(&self) -> Result<(), String> {
        if let Some(dir) = self.path.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let windows: Vec<&Value> = self.states.iter().map(|(_, v)| v).collect();
        let text = serde_json::to_string(&json!({ "version": 2, "windows": windows })).map_err(|e| e.to_string())?;
        fs::write(&self.path, text).map_err(|e| e.to_string())
    }
}
