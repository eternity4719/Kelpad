//! 用自带的新版 ConPTY(见 conpty/README.md):系统自带的旧版会删掉「暗淡」样式,补全预测、cc 的灰字全变成白的。
//! 两个文件编进 exe,启动时解压到 %LOCALAPPDATA%\Kelpad\conpty\<版本>\,再把这个目录加进 DLL 搜索路径,
//! portable-pty 加载 `conpty.dll` 时就先找到它,它再起同目录的 OpenConsole.exe。哪一步失败都退回系统自带的,终端照常能用。

use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

const VERSION: &str = "1.25.261109001";
const FILES: [(&str, &[u8]); 2] = [
    ("conpty.dll", include_bytes!("../conpty/conpty.dll")),
    ("OpenConsole.exe", include_bytes!("../conpty/OpenConsole.exe")),
];

/// 启动时、开第一个终端之前调
pub fn use_bundled() {
    let Some(dir) = extract() else {
        return;
    };
    let wide: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY:传的是以 0 结尾的路径,调用期间一直有效
    unsafe {
        windows_sys::Win32::System::LibraryLoader::SetDllDirectoryW(wide.as_ptr());
    }
}

/// 解压到版本目录;已经有了(大小对得上)就不再写。返回目录
fn extract() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    let dir = Path::new(&base).join("Kelpad").join("conpty").join(VERSION);
    std::fs::create_dir_all(&dir).ok()?;
    for (name, bytes) in FILES {
        let path = dir.join(name);
        let same = std::fs::metadata(&path).is_ok_and(|m| m.len() == bytes.len() as u64);
        if same {
            continue;
        }
        // 先写临时文件再改名:另一个 Kelpad 正在用旧文件、或者写到一半被关,都不会留下坏文件
        let tmp = dir.join(format!("{name}.tmp"));
        std::fs::write(&tmp, bytes).ok()?;
        std::fs::rename(&tmp, &path).ok()?;
    }
    Some(dir)
}
