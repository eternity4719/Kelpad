//! 自定义状态栏(和 Claude Code 的 statusLine 一个思路):settings.json 里配一条命令,
//! 界面定时调这里跑一次,输出的第一行显示在底部状态栏左边,可以带颜色(ANSI 转义码)。
//!
//! ```json
//! "statusLine": { "command": "node D:/tools/kelpad-status.js", "intervalSeconds": 5 }
//! ```
//! 命令在当前项目目录里跑,标准输入给一段 JSON:`{"project": {"name", "path"}, "file": 当前打开的文件或 null}`。
//! 超过 5 秒没跑完就结束它,这一轮不显示。

use crate::{proc, settings};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::{Read, Write};
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};

const TIMEOUT: Duration = Duration::from_secs(5);
const DEFAULT_INTERVAL: u64 = 5;

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StatusLine {
    pub command: String,
    /// 多久跑一次,默认 5 秒,最少 1 秒
    pub interval_seconds: Option<u64>,
}

/// 没配返回 null;配了返回 `{"text": 第一行或 null, "interval": 秒, "error": 出错原因或 null}`
pub fn run(config_dir: &Path, root: &str, input: &Value) -> Value {
    let Some(conf) = settings::load(config_dir).status_line.filter(|s| !s.command.trim().is_empty()) else {
        return Value::Null;
    };
    let interval = conf.interval_seconds.unwrap_or(DEFAULT_INTERVAL).max(1);
    let (text, error) = match exec(&conf.command, root, input) {
        Ok(t) => (Some(t), None),
        Err(e) => (None, Some(e)),
    };
    json!({ "text": text, "interval": interval, "error": error })
}

fn exec(command: &str, root: &str, input: &Value) -> Result<String, String> {
    let mut cmd = proc::shell(command);
    if Path::new(root).is_dir() {
        cmd.current_dir(root);
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(input.to_string().as_bytes());
    }
    // 标准输出、标准错误都放别的线程读:不读的话写多了管道满,程序卡住,永远跑不完
    let drain = |pipe: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut p) = pipe {
                let _ = p.read_to_end(&mut buf);
            }
            buf
        })
    };
    let out_reader = drain(child.stdout.take().map(|p| Box::new(p) as Box<dyn Read + Send>));
    let err_reader = drain(child.stderr.take().map(|p| Box::new(p) as Box<dyn Read + Send>));
    let start = Instant::now();
    let status = loop {
        if let Some(s) = child.try_wait().map_err(|e| e.to_string())? {
            break s;
        }
        if start.elapsed() > TIMEOUT {
            proc::kill_tree(child.id());
            // 收尸:不 wait 的话 Linux 上每超时一次留一个僵尸进程
            let _ = child.wait();
            return Err(crate::tr!("超过 5 秒没跑完", "Took longer than 5 seconds"));
        }
        std::thread::sleep(Duration::from_millis(30));
    };
    let out = out_reader.join().unwrap_or_default();
    let text = String::from_utf8_lossy(&out);
    let first = text.lines().find(|l| !l.trim().is_empty()).unwrap_or_default().trim_end().to_owned();
    if !status.success() && first.is_empty() {
        let err = err_reader.join().unwrap_or_default();
        let err = String::from_utf8_lossy(&err).lines().next().unwrap_or_default().to_owned();
        let code = status.code().unwrap_or(-1);
        return Err(crate::tr!("退出代码 {code}:{err}", "Exit code {code}: {err}"));
    }
    Ok(first)
}
