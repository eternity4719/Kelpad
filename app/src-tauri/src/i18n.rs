//! 后端给界面看的文字(报错、语言服务状态)跟着界面语言走。界面切语言时调 `set_language`。

use std::sync::atomic::{AtomicBool, Ordering};

static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn is_en() -> bool {
    ENGLISH.load(Ordering::Relaxed)
}

#[tauri::command]
pub fn set_language(lang: String) {
    ENGLISH.store(!lang.starts_with("zh"), Ordering::Relaxed);
}

/// `tr!("打不开 {path}:{e}", "Cannot open {path}: {e}")`:按当前语言挑一句 format,变量直接从作用域里取
#[macro_export]
macro_rules! tr {
    ($zh:literal, $en:literal) => {
        if $crate::i18n::is_en() { format!($en) } else { format!($zh) }
    };
}
