//! Git 面板的后端:全部调本机 git 命令,和命令行行为一致(钩子、凭据、配置照旧)。
//! 查状态带 --no-optional-locks,不和终端里同时跑的 git 抢锁。

use crate::files::{decode_text, is_binary};
use crate::proc;
use crate::settings;
use serde::Serialize;
use std::io::Write;
use std::path::Path;
use std::process::Stdio;
use tauri::AppHandle;

fn git_cmd(root: &str, extra: &[String]) -> std::process::Command {
    let mut cmd = proc::hidden(Path::new("git"));
    cmd.current_dir(root)
        .args(extra)
        .args(["--no-optional-locks", "-c", "core.quotepath=false", "-c", "color.ui=never"])
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    cmd
}

/// 跑一条 git,成功返回标准输出;失败把 git 自己的报错原样返回给界面显示
fn run(root: &str, args: &[&str]) -> Result<Vec<u8>, String> {
    run_with(root, &[], args, None)
}

fn run_with(root: &str, extra: &[String], args: &[&str], stdin: Option<&str>) -> Result<Vec<u8>, String> {
    let mut cmd = git_cmd(root, extra);
    cmd.args(args).stdout(Stdio::piped()).stderr(Stdio::piped());
    if stdin.is_some() {
        cmd.stdin(Stdio::piped());
    }
    let mut child = cmd.spawn().map_err(|e| crate::tr!("起不了 git:{e}", "Cannot start git: {e}"))?;
    if let Some(input) = stdin {
        child.stdin.take().unwrap().write_all(input.as_bytes()).map_err(|e| e.to_string())?;
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
        return Ok(out.stdout);
    }
    let msg = format!("{}{}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout));
    Err(msg.trim().to_owned())
}

fn text(bytes: Vec<u8>) -> String {
    String::from_utf8_lossy(&bytes).into_owned()
}

/// 慢活(git、搜索)放到阻塞线程池,不卡界面线程
pub async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

// ---------- 状态 ----------

#[derive(Serialize)]
pub struct FileStatus {
    path: String,
    orig: Option<String>,
    /// 暂存区那一列(porcelain 的 X)
    index: String,
    /// 工作区那一列(porcelain 的 Y)
    worktree: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    is_repo: bool,
    branch: Option<String>,
    upstream: Option<String>,
    ahead: u32,
    behind: u32,
    files: Vec<FileStatus>,
}

#[tauri::command]
pub async fn git_status(root: String) -> Result<Status, String> {
    blocking(move || {
        let out = match run(&root, &["status", "--porcelain=v1", "-z", "--branch", "-unormal"]) {
            Ok(o) => o,
            Err(e) if e.contains("not a git repository") => {
                return Ok(Status { is_repo: false, branch: None, upstream: None, ahead: 0, behind: 0, files: vec![] });
            }
            Err(e) => return Err(e),
        };
        let raw = text(out);
        let mut parts = raw.split('\0').filter(|s| !s.is_empty());
        let mut status = Status { is_repo: true, branch: None, upstream: None, ahead: 0, behind: 0, files: vec![] };
        while let Some(entry) = parts.next() {
            if let Some(head) = entry.strip_prefix("## ") {
                parse_branch_line(head, &mut status);
                continue;
            }
            if entry.len() < 4 {
                continue;
            }
            let (x, y) = (&entry[0..1], &entry[1..2]);
            let path = entry[3..].to_owned();
            // 改名/复制的下一项是原路径
            let orig = if x == "R" || x == "C" || y == "R" || y == "C" { parts.next().map(str::to_owned) } else { None };
            status.files.push(FileStatus { path, orig, index: x.into(), worktree: y.into() });
        }
        Ok(status)
    })
    .await
}

/// `main...origin/main [ahead 1, behind 2]`、`No commits yet on main`、`HEAD (no branch)`
fn parse_branch_line(head: &str, status: &mut Status) {
    if let Some(b) = head.strip_prefix("No commits yet on ") {
        status.branch = Some(b.to_owned());
        return;
    }
    if head.starts_with("HEAD (no branch)") {
        status.branch = None;
        return;
    }
    let (names, track) = head.split_once(" [").map_or((head, ""), |(n, t)| (n, t));
    let (branch, upstream) = names.split_once("...").map_or((names, None), |(b, u)| (b, Some(u.to_owned())));
    status.branch = Some(branch.to_owned());
    status.upstream = upstream;
    for item in track.trim_end_matches(']').split(", ") {
        if let Some(n) = item.strip_prefix("ahead ") {
            status.ahead = n.parse().unwrap_or(0);
        }
        if let Some(n) = item.strip_prefix("behind ") {
            status.behind = n.parse().unwrap_or(0);
        }
    }
}

// ---------- 两个版本的内容(给 diff 弹窗) ----------

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Blob {
    Text { text: String },
    Binary,
    Missing,
}

#[derive(Serialize)]
pub struct Versions {
    old: Blob,
    new: Blob,
}

fn blob_from_bytes(bytes: Vec<u8>) -> Blob {
    if is_binary(&bytes) {
        return Blob::Binary;
    }
    Blob::Text { text: decode_text(&bytes).0 }
}

fn show(root: &str, spec: &str) -> Blob {
    run(root, &["show", spec]).map(blob_from_bytes).unwrap_or(Blob::Missing)
}

/// mode:`worktree` = 暂存区 → 工作区(还没暂存的改动);`index` = HEAD → 暂存区(已暂存的);其他 = 提交号,看那次提交改了什么
#[tauri::command]
pub async fn git_versions(root: String, path: String, orig: Option<String>, mode: String) -> Result<Versions, String> {
    blocking(move || {
        let old_path = orig.as_deref().unwrap_or(&path);
        let versions = match mode.as_str() {
            "worktree" => {
                let full = Path::new(&root).join(&path);
                let new = std::fs::read(&full).map(blob_from_bytes).unwrap_or(Blob::Missing);
                Versions { old: show(&root, &format!(":{old_path}")), new }
            }
            "index" => Versions { old: show(&root, &format!("HEAD:{old_path}")), new: show(&root, &format!(":{path}")) },
            hash => Versions {
                old: show(&root, &format!("{hash}^:{old_path}")),
                new: show(&root, &format!("{hash}:{path}")),
            },
        };
        Ok(versions)
    })
    .await
}

// ---------- 暂存、撤销、提交 ----------

#[tauri::command]
pub async fn git_stage(root: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || {
        let mut args = vec!["add", "-A", "--"];
        args.extend(paths.iter().map(String::as_str));
        run(&root, &args).map(drop)
    })
    .await
}

#[tauri::command]
pub async fn git_unstage(root: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || {
        let mut args = vec!["restore", "--staged", "--"];
        args.extend(paths.iter().map(String::as_str));
        if run(&root, &args).is_ok() {
            return Ok(());
        }
        // 还没有任何提交时 restore --staged 不能用
        let mut args = vec!["rm", "--cached", "-r", "--quiet", "--"];
        args.extend(paths.iter().map(String::as_str));
        run(&root, &args).map(drop)
    })
    .await
}

/// 撤销工作区改动:跟踪的文件还原成暂存区的样子,没跟踪的直接删掉(界面上会先确认)
#[tauri::command]
pub async fn git_discard(root: String, tracked: Vec<String>, untracked: Vec<String>) -> Result<(), String> {
    blocking(move || {
        if !tracked.is_empty() {
            let mut args = vec!["restore", "--worktree", "--"];
            args.extend(tracked.iter().map(String::as_str));
            run(&root, &args)?;
        }
        if !untracked.is_empty() {
            let mut args = vec!["clean", "-fd", "--"];
            args.extend(untracked.iter().map(String::as_str));
            run(&root, &args)?;
        }
        Ok(())
    })
    .await
}

/// 提交。all = 先把全部改动(含新文件)暂存再提交,界面在暂存区为空时用它
#[tauri::command]
pub async fn git_commit(root: String, message: String, all: bool, amend: bool) -> Result<String, String> {
    blocking(move || {
        if all {
            run(&root, &["add", "-A"])?;
        }
        let mut args = vec!["commit", "-F", "-"];
        if amend {
            args.push("--amend");
        }
        run_with(&root, &[], &args, Some(&message)).map(text)
    })
    .await
}

// ---------- 推送、拉取 ----------

/// 远端地址命中设置里的 gitRemoteArgs 时,加上那几个参数
fn remote_args(app: &AppHandle, root: &str) -> Vec<String> {
    let rules = settings::load(app).git_remote_args;
    if rules.is_empty() {
        return vec![];
    }
    let remotes = run(root, &["remote", "-v"]).map(text).unwrap_or_default();
    rules
        .into_iter()
        .filter(|r| !r.pattern.is_empty() && remotes.contains(&r.pattern))
        .flat_map(|r| r.args)
        .collect()
}

/// op:push / pull / fetch。拉取只快进,推送从不强推
#[tauri::command]
pub async fn git_remote(app: AppHandle, root: String, op: String) -> Result<String, String> {
    blocking(move || {
        let extra = remote_args(&app, &root);
        let out = match op.as_str() {
            "push" => {
                let has_upstream = run(&root, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]).is_ok();
                if has_upstream {
                    run_with(&root, &extra, &["push"], None)
                } else {
                    run_with(&root, &extra, &["push", "-u", "origin", "HEAD"], None)
                }
            }
            "pull" => run_with(&root, &extra, &["pull", "--ff-only"], None),
            "fetch" => run_with(&root, &extra, &["fetch", "--prune"], None),
            other => return Err(crate::tr!("不认识的操作:{other}", "Unknown operation: {other}")),
        }?;
        Ok(text(out))
    })
    .await
}

// ---------- 历史 ----------

#[derive(Serialize)]
pub struct Commit {
    hash: String,
    parents: Vec<String>,
    author: String,
    time: i64,
    refs: Vec<String>,
    subject: String,
}

#[tauri::command]
pub async fn git_log(root: String, all: bool, limit: u32) -> Result<Vec<Commit>, String> {
    blocking(move || {
        let n = format!("-n{limit}");
        let mut args = vec!["log", "--topo-order", &n, "--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e"];
        args.push(if all { "--all" } else { "HEAD" });
        let raw = match run(&root, &args) {
            Ok(o) => text(o),
            // 空仓库没有 HEAD
            Err(e) if e.contains("does not have any commits") || e.contains("unknown revision") => return Ok(vec![]),
            Err(e) => return Err(e),
        };
        Ok(raw
            .split('\x1e')
            .filter_map(|rec| {
                let f: Vec<&str> = rec.trim_start_matches('\n').split('\x1f').collect();
                if f.len() < 6 {
                    return None;
                }
                Some(Commit {
                    hash: f[0].to_owned(),
                    parents: f[1].split_whitespace().map(str::to_owned).collect(),
                    author: f[2].to_owned(),
                    time: f[3].parse().unwrap_or(0),
                    refs: f[4].split(", ").filter(|s| !s.is_empty()).map(str::to_owned).collect(),
                    subject: f[5].to_owned(),
                })
            })
            .collect())
    })
    .await
}

#[derive(Serialize)]
pub struct ChangedFile {
    path: String,
    orig: Option<String>,
    status: String,
}

#[derive(Serialize)]
pub struct CommitDetail {
    hash: String,
    author: String,
    email: String,
    time: i64,
    body: String,
    files: Vec<ChangedFile>,
}

#[tauri::command]
pub async fn git_commit_detail(root: String, hash: String) -> Result<CommitDetail, String> {
    blocking(move || {
        let head = text(run(&root, &["show", "-s", "--format=%H%x1f%an%x1f%ae%x1f%at%x1f%B", &hash])?);
        let f: Vec<&str> = head.splitn(5, '\x1f').collect();
        if f.len() < 5 {
            return Err(crate::tr!("读不到提交 {hash}", "Cannot read commit {hash}"));
        }
        // 合并提交只看相对第一个父提交改了什么
        let raw = text(run(
            &root,
            &["diff-tree", "-r", "-M", "--root", "--no-commit-id", "--name-status", "-z", "-m", "--first-parent", &hash],
        )?);
        let mut parts = raw.split('\0').filter(|s| !s.is_empty());
        let mut files = Vec::new();
        while let Some(code) = parts.next() {
            let status = code[..1].to_owned();
            let renamed = status == "R" || status == "C";
            let first = parts.next().unwrap_or_default().to_owned();
            let (path, orig) = if renamed { (parts.next().unwrap_or_default().to_owned(), Some(first)) } else { (first, None) };
            files.push(ChangedFile { path, orig, status });
        }
        Ok(CommitDetail {
            hash: f[0].to_owned(),
            author: f[1].to_owned(),
            email: f[2].to_owned(),
            time: f[3].parse().unwrap_or(0),
            body: f[4].trim_end().to_owned(),
            files,
        })
    })
    .await
}

// ---------- 远端 ----------

#[derive(Serialize)]
pub struct Remote {
    name: String,
    fetch: String,
    push: String,
}

/// 地址里的账号密码、令牌(`https://user:token@host/...`)换成 `***`,不在界面上明文显示
fn hide_credentials(url: &str) -> String {
    let Some(scheme_end) = url.find("://") else {
        return url.to_owned();
    };
    let rest = &url[scheme_end + 3..];
    let host_end = rest.find('/').unwrap_or(rest.len());
    let Some(at) = rest[..host_end].rfind('@') else {
        return url.to_owned();
    };
    format!("{}***@{}", &url[..scheme_end + 3], &rest[at + 1..])
}

#[tauri::command]
pub async fn git_remotes(root: String) -> Result<Vec<Remote>, String> {
    blocking(move || {
        let raw = text(run(&root, &["remote", "-v"])?);
        let mut remotes: Vec<Remote> = Vec::new();
        // 每行 `origin<TAB>https://… (fetch)`,同一个远端拉取、推送各一行
        for line in raw.lines() {
            let Some((name, rest)) = line.split_once('\t') else {
                continue;
            };
            let (url, kind) = rest.rsplit_once(' ').unwrap_or((rest, ""));
            let url = hide_credentials(url);
            let idx = match remotes.iter().position(|r| r.name == name) {
                Some(i) => i,
                None => {
                    remotes.push(Remote { name: name.to_owned(), fetch: String::new(), push: String::new() });
                    remotes.len() - 1
                }
            };
            if kind == "(push)" {
                remotes[idx].push = url;
            } else {
                remotes[idx].fetch = url;
            }
        }
        Ok(remotes)
    })
    .await
}

/// 在浏览器里打开网页地址(只认 http/https,防止被拿来起别的程序)
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(crate::tr!("只能打开网页地址:{url}", "Only web addresses can be opened: {url}"));
    }
    crate::proc::spawn_detached("explorer.exe", Path::new(&url)).map_err(|e| e.to_string())
}

// ---------- 分支 ----------

#[derive(Serialize)]
pub struct Branch {
    name: String,
    current: bool,
    remote: bool,
    upstream: Option<String>,
}

#[tauri::command]
pub async fn git_branches(root: String) -> Result<Vec<Branch>, String> {
    blocking(move || {
        let raw = text(run(
            &root,
            &["for-each-ref", "--format=%(refname)%1f%(HEAD)%1f%(upstream:short)", "refs/heads", "refs/remotes"],
        )?);
        Ok(raw
            .lines()
            .filter_map(|line| {
                let f: Vec<&str> = line.split('\x1f').collect();
                let full = *f.first()?;
                if full.ends_with("/HEAD") {
                    return None;
                }
                let remote = full.starts_with("refs/remotes/");
                let name = full.trim_start_matches("refs/heads/").trim_start_matches("refs/remotes/").to_owned();
                Some(Branch {
                    name,
                    current: f.get(1) == Some(&"*"),
                    remote,
                    upstream: f.get(2).filter(|s| !s.is_empty()).map(|s| s.to_string()),
                })
            })
            .collect())
    })
    .await
}

/// 切分支;create = 从当前位置新建再切过去。远端分支传 `origin/xxx` 时切到同名本地分支(没有就自动建、跟踪它)
#[tauri::command]
pub async fn git_checkout(root: String, name: String, create: bool) -> Result<(), String> {
    blocking(move || {
        if create {
            return run(&root, &["switch", "-c", &name]).map(drop);
        }
        run(&root, &["switch", &name]).map(drop)
    })
    .await
}
