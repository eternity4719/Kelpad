# 自带的 ConPTY

Windows 10 系统自带的 ConPTY 比较旧,会把程序输出里的「暗淡」样式(`ESC[2m`)删掉:
PowerShell 的补全预测、Claude Code 的灰色提示就和正常文字一样白,分不清。
Windows Terminal、WezTerm 都自带新版 ConPTY 解决这个问题,Kelpad 照做。

这两个文件编进 Kelpad.exe(`src/conpty.rs`),启动时解压到 `%LOCALAPPDATA%\Kelpad\conpty\<版本>\`,
portable-pty 会优先加载它而不是系统的。

| 文件 | 大小 | SHA256 |
|---|---|---|
| `conpty.dll` | 119,608 | `e971856f89748dc3b458125e9afdd79b5e9574a7c937676116d3cbbd3b71f492` |
| `OpenConsole.exe` | 1,089,336 | `b17e48b07ef153b420f0a6e178bacd31fb4c3390e21ae746586213fc0719a775` |

- 来源:nuget.org 上微软官方的包 `Microsoft.Windows.Console.ConPTY` 1.25.261109001
  (`runtimes/win-x64/native/conpty.dll`、`build/native/runtimes/x64/OpenConsole.exe`),两个文件都有微软的数字签名
- 许可:MIT,见同目录 `LICENSE`(项目 https://github.com/microsoft/terminal)
- 升级:下新版的包取出这两个文件替换,改 `src/conpty.rs` 里的 `VERSION`(缓存目录按版本分,新旧不打架),更新上面的表
