//! 界面调后端的命令总表:命令名 + JSON 参数(键名和前端传的一样,驼峰)→ JSON 结果。
//! 桌面版的 `call` 命令和网页版的 `POST /api/call/<命令>` 都转到这里,两边共用一份,加命令只改这儿。
//! 终端(要往回推输出)和只有桌面版才有的(资源管理器、右键菜单、记事本)不在这里。
//! 会跑 git、读文件、等界面回 MCP 的结果,调用方放到阻塞线程上跑。

use crate::mcp::Mcp;
use crate::preview::{self, Previews};
use crate::windows::Windows;
use crate::{Emit, definitions, files, git, i18n, settings};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::path::PathBuf;

#[derive(Clone)]
pub struct Core {
    pub previews: Previews,
    pub mcp: Mcp,
    /// 各窗口的界面状态、项目和终端
    pub windows: Windows,
    emit: Emit,
    /// 设置、界面状态存在哪
    pub config_dir: PathBuf,
    /// HTML 预览网址的前缀,后面接 `<口令>/<路径>`(桌面版是本机小服务的地址,网页版是 `/preview/`)
    pub preview_base: String,
}

impl Core {
    pub fn new(emit: Emit, config_dir: PathBuf, preview_base: String) -> Self {
        let windows = Windows::new(&config_dir);
        Self {
            previews: Previews::default(),
            mcp: Mcp::new(emit.clone(), &config_dir, windows.clone()),
            windows,
            emit,
            config_dir,
            preview_base,
        }
    }

    /// 往界面推事件(target = 哪个窗口,None 全部)
    pub fn emit(&self, target: Option<&str>, name: &str, payload: Value) {
        (self.emit)(target, name, payload);
    }

    pub fn call(&self, cmd: &str, args: Value) -> Result<Value, String> {
        let a = Args(args);
        let dir = &self.config_dir;
        match cmd {
            "list_dir" => ok(files::list_dir(&a.s("path")?)?),
            "read_file" => ok(files::read_file(&a.s("path")?)?),
            "file_mtime" => ok(files::file_mtime(&a.s("path")?)),
            "path_is_dir" => ok(files::is_dir(&a.s("path")?)),
            "list_files" => ok(files::list_files(&a.s("root")?)),
            "search_text" => ok(files::search_text(&a.s("root")?, &a.s("query")?, a.get("regex")?, a.get("caseSensitive")?)?),
            // 跳到定义:按名字认定义写法,不是语言服务
            "find_definitions" => ok(definitions::find(&a.s("root")?, &a.s("path")?, &a.s("name")?, a.get("line")?, a.get("col")?)),

            "git_status" => ok(git::status(&a.s("root")?)?),
            "git_versions" => {
                let orig: Option<String> = a.get("orig")?;
                ok(git::versions(&a.s("root")?, &a.s("path")?, orig.as_deref(), &a.s("mode")?))
            }
            "git_stage" => ok(git::stage(&a.s("root")?, &a.get::<Vec<String>>("paths")?)?),
            "git_unstage" => ok(git::unstage(&a.s("root")?, &a.get::<Vec<String>>("paths")?)?),
            "git_discard" => ok(git::discard(&a.s("root")?, &a.get::<Vec<String>>("tracked")?, &a.get::<Vec<String>>("untracked")?)?),
            "git_commit" => ok(git::commit(&a.s("root")?, &a.s("message")?, a.get("all")?, a.get("amend")?)?),
            "git_remote" => ok(git::remote(&a.s("root")?, &a.s("op")?, settings::load(dir).git_remote_args)?),
            "git_log" => ok(git::log(&a.s("root")?, a.get("all")?, a.get("limit")?)?),
            "git_commit_detail" => ok(git::commit_detail(&a.s("root")?, &a.s("hash")?)?),
            "git_branches" => ok(git::branches(&a.s("root")?)?),
            "git_checkout" => ok(git::checkout(&a.s("root")?, &a.s("name")?, a.get("create")?)?),
            "git_remotes" => ok(git::remotes(&a.s("root")?)?),


            "list_shells" => ok(crate::pty::list_shells()),

            "get_appearance" => ok(settings::get_appearance(dir)),
            "custom_themes" => ok(settings::load(dir).themes),
            "save_appearance" => {
                let appearance: settings::Appearance = a.get("appearance")?;
                settings::save_appearance(dir, appearance.clone())?;
                // 别的窗口跟着换字体、主题
                self.emit(None, "appearance-changed", serde_json::to_value(appearance).map_err(|e| e.to_string())?);
                ok(())
            }
            "list_fonts" => ok(settings::list_fonts()),
            "set_language" => ok(i18n::set_language(&a.s("lang")?)),
            // 窗口:界面状态按窗口存;项目和终端同步过来,MCP 按它找窗口
            "load_state" => ok(self.windows.load(&a.s("window")?)),
            "save_state" => {
                let state: Value = serde_json::from_str(&a.s("json")?).map_err(|e| e.to_string())?;
                ok(self.windows.save(&a.s("window")?, state)?)
            }
            "window_sync" => ok(self.windows.sync(&a.s("window")?, &a.get::<Vec<String>>("projects")?, a.get("terminals")?)),

            // 自定义状态栏:跑一次设置里的命令,没配返回 null
            "statusline" => ok(crate::statusline::run(dir, &a.s("root")?, &a.get::<Value>("input")?)),

            // MCP:界面做完 AI 要的事回结果;设置里显示接入信息
            "mcp_reply" => ok(self.mcp.reply(a.get("id")?, a.get("ok")?, a.get("result")?)),
            "mcp_info" => ok(json!({
                "token": self.mcp.token(),
                "port": self.mcp.listening().and_then(Result::ok),
                "error": self.mcp.listening().and_then(Result::err),
            })),

            // 项目里某个文件的预览网址(相对路径照网站规矩解析)
            "preview_url" => {
                let (root, path) = (a.s("root")?, a.s("path")?);
                let token = self.previews.token_for(&root);
                ok(format!("{}{token}/{}", self.preview_base, preview::url_path(&root, &path)))
            }

            other => Err(crate::tr!("不认识的命令:{other}", "Unknown command: {other}")),
        }
    }
}

fn ok<T: Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

struct Args(Value);

impl Args {
    /// 缺的参数按 null 解析:Option 得到 None,必填的报「缺参数」
    fn get<T: DeserializeOwned>(&self, key: &str) -> Result<T, String> {
        let v = self.0.get(key).cloned().unwrap_or(Value::Null);
        serde_json::from_value(v).map_err(|e| crate::tr!("参数 {key} 不对:{e}", "Bad argument {key}: {e}"))
    }

    fn s(&self, key: &str) -> Result<String, String> {
        self.get(key)
    }
}
