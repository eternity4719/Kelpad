mod files;
mod pty;
mod store;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(pty::Ptys::default())
        .invoke_handler(tauri::generate_handler![
            files::list_dir,
            files::read_file,
            files::file_mtime,
            files::git_branch,
            pty::list_shells,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            store::load_state,
            store::save_state,
        ])
        .run(tauri::generate_context!())
        .expect("Kelpad 启动失败");
}
