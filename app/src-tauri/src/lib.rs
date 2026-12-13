mod files;
mod git;
mod i18n;
mod lsp;
mod proc;
mod pty;
mod settings;
mod shell;
mod store;

use tauri::{Emitter, Manager};

pub fn run() {
    proc::contain_children();
    shell::sync_context_menu();
    tauri::Builder::default()
        // 必须第一个注册:再开一个 Kelpad 时把参数(右键菜单传来的文件夹)交给已经开着的这个,自己退出
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(dir) = shell::folder_arg(&args, &cwd) {
                let _ = app.emit("open-folder", dir);
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(pty::Ptys::default())
        .manage(lsp::Lsps::default())
        .invoke_handler(tauri::generate_handler![
            files::list_dir,
            files::read_file,
            files::file_mtime,
            files::list_files,
            files::search_text,
            git::git_status,
            git::git_versions,
            git::git_stage,
            git::git_unstage,
            git::git_discard,
            git::git_commit,
            git::git_remote,
            git::git_log,
            git::git_commit_detail,
            git::git_branches,
            git::git_checkout,
            git::git_remotes,
            git::open_url,
            lsp::lsp_open,
            lsp::lsp_request,
            shell::startup_folder,
            shell::reveal_in_explorer,
            shell::path_is_dir,
            shell::context_menu_enabled,
            shell::set_context_menu,
            lsp::lsp_change,
            lsp::lsp_close,
            lsp::lsp_list,
            lsp::lsp_stop,
            lsp::lsp_stop_root,
            pty::list_shells,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            settings::open_settings,
            settings::get_appearance,
            settings::save_appearance,
            settings::list_fonts,
            i18n::set_language,
            store::load_state,
            store::save_state,
        ])
        .build(tauri::generate_context!())
        .expect("Kelpad 启动失败")
        .run(|app, event| {
            // 关窗口时把语言服务一起结束,别留下没人管的 java/node 进程
            if let tauri::RunEvent::Exit = event {
                lsp::kill_all(app);
            }
        });
}
