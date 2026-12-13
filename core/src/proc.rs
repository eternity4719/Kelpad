//! 起子进程的公共件。
//! Windows:发布版是窗口程序,直接起控制台程序会闪一下黑框,一律带 CREATE_NO_WINDOW;`.cmd` / `.bat` 经 cmd.exe 起。
//! Linux:每个子进程自成一个进程组,结束时整组一起杀(状态栏命令这类经 sh 起的,还会再起子进程)。

use std::path::Path;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 起子进程用的 Command:Windows 不弹黑框、`.cmd` 经 cmd.exe;Linux 自成进程组。都去掉 NO_COLOR
pub fn hidden(program: &Path) -> Command {
    #[cfg(windows)]
    let mut cmd = {
        let is_script = program
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"));
        let mut c = if is_script {
            let mut c = Command::new("cmd.exe");
            c.arg("/d").arg("/c").arg(program);
            c
        } else {
            Command::new(program)
        };
        c.creation_flags(CREATE_NO_WINDOW);
        c
    };
    #[cfg(unix)]
    let mut cmd = {
        use std::os::unix::process::CommandExt;
        let mut c = Command::new(program);
        c.process_group(0);
        c
    };
    cmd.env_remove("NO_COLOR");
    cmd
}

/// 用系统的 shell 跑一整条命令行(用户在设置里写的,比如自定义状态栏):Windows 走 cmd /c,Linux 走 sh -c
pub fn shell(command: &str) -> Command {
    #[cfg(windows)]
    {
        let mut cmd = hidden(Path::new("cmd.exe"));
        // /s 加整体引号:命令里自己带引号的(路径有空格)也原样交给 cmd
        cmd.raw_arg(format!("/d /s /c \"{command}\""));
        cmd
    }
    #[cfg(unix)]
    {
        let mut cmd = hidden(Path::new("sh"));
        cmd.arg("-c").arg(command);
        cmd
    }
}

/// 桌面版启动时调一次:把自己放进一个「句柄关闭就结束全部进程」的作业对象。
/// 之后起的子进程、孙进程都自动在里面,被强杀或崩溃时系统关掉句柄,终端里的程序、状态栏命令不会变成没人管的孤儿进程。
/// 用记事本打开设置这种该留下来的,起的时候带 CREATE_BREAKAWAY_FROM_JOB(作业允许脱离)
#[cfg(windows)]
pub fn contain_children() {
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_BREAKAWAY_OK, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation, SetInformationJobObject,
    };
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    // SAFETY:都是传值或指向本地结构体的指针;作业句柄故意不关,进程退出时由系统关
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_BREAKAWAY_OK;
        SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        AssignProcessToJobObject(job, GetCurrentProcess());
    }
}

/// 起一个不随 Kelpad 退出而结束的程序(记事本打开设置文件、资源管理器)
#[cfg(windows)]
pub fn spawn_detached(program: &str, arg: &Path) -> std::io::Result<()> {
    Command::new(program).arg(arg).creation_flags(CREATE_BREAKAWAY_FROM_JOB).spawn().map(drop)
}

/// 起的进程脱离 Kelpad 的作业对象(Kelpad 退出时不跟着结束)
#[cfg(windows)]
pub const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;

/// 连子进程一起结束(经 cmd.exe / sh 起的命令,只杀最外层杀不到里面真正干活的程序)
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    let _ = Command::new("taskkill")
        .args(["/T", "/F", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    // hidden() 起的进程自成一组,组号就是它的进程号:负号表示整组
    #[cfg(unix)]
    let _ = Command::new("kill").args(["-KILL", "--", &format!("-{pid}")]).output();
}
