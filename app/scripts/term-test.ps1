# 终端显示对比测试:宽度、文字样式、颜色、超链接。在 Kelpad 和 Windows Terminal 里各跑一遍对比截图
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$e = [char]27
function U($cp) { [char]::ConvertFromUtf32($cp) }
Clear-Host

Write-Host "== 宽度:每行样例后面紧跟 |,宽度算对的话 | 贴着字、不压字、不空格 =="
Write-Host "          1234567890123456"
$samples = [ordered]@{
  "ascii"      = "abc"
  "cjk"        = "中文字"
  "fullwidth"  = "，。、！（）"
  "emoji"      = (U 0x1F600) + (U 0x2705) + (U 0x1F680)
  "heart+vs16" = (U 0x2764) + (U 0xFE0F)
  "skin tone"  = (U 0x1F44D) + (U 0x1F3FD)
  "zwj family" = (U 0x1F468) + (U 0x200D) + (U 0x1F469) + (U 0x200D) + (U 0x1F467)
  "flag"       = (U 0x1F1E8) + (U 0x1F1F3)
  "cc symbols" = (U 0x23FA) + (U 0x273B) + (U 0x2733) + (U 0x23BF) + (U 0x25CF)
  "check/warn" = (U 0x2714) + (U 0x2718) + (U 0x26A0) + (U 0x26A0) + (U 0xFE0F)
  "arrows"     = (U 0x25B6) + (U 0x2192) + (U 0x2026) + (U 0x2022)
  "box"        = (U 0x256D) + (U 0x2500) + (U 0x256E) + (U 0x2502) + (U 0x2570) + (U 0x256F)
}
foreach ($k in $samples.Keys) { Write-Host ("{0,-10}" -f $k) -NoNewline; Write-Host "$($samples[$k])|" }

Write-Host ""
Write-Host "== 文字样式 =="
Write-Host "normal $e[1mbold$e[0m $e[2mdim$e[0m $e[3mitalic$e[0m $e[1;3mbold-italic$e[0m $e[7minverse$e[0m $e[8mhidden$e[0m(hidden)"
Write-Host "$e[4munderline$e[0m $e[21mdouble$e[0m $e[4:3mcurly$e[0m $e[4:4mdotted$e[0m $e[4:5mdashed$e[0m $e[4;58;2;255;80;80mred-underline$e[0m $e[4:3;58;5;45mcurly-cyan$e[0m"
Write-Host "$e[9mstrike$e[0m $e[53moverline$e[0m $e[5mblink$e[0m $e[2;3m$e[97mprediction(97;2;3)$e[0m"

Write-Host ""
Write-Host "== 颜色 =="
$line = ""; foreach ($i in 30..37) { $line += "$e[${i}m## " }; Write-Host "$line$e[0m"
$line = ""; foreach ($i in 90..97) { $line += "$e[${i}m## " }; Write-Host "$line$e[0m"
$line = ""; foreach ($i in 16..51) { $line += "$e[48;5;${i}m " }; Write-Host "$line$e[0m 256"
$line = ""; foreach ($i in 0..47) { $r = [int](255 * $i / 47); $line += "$e[48;2;$r;100;$(255 - $r)m " }; Write-Host "$line$e[0m truecolor"

Write-Host ""
Write-Host "== 超链接(OSC 8):下面这个词应该能点 =="
Write-Host "$e]8;;https://github.com/microsoft/terminal$e\Windows Terminal$e]8;;$e\ <- link"
