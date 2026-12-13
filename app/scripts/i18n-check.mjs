// 核对 Kelpad 的翻译:用到的中文都有英文、没有漏包 t() 的中文字符串。在 app 目录跑 npm run i18n:check
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const app = process.argv[2];
const files = [];
const walk = (d) =>
  readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  });
walk(join(app, "src"));

const dictSrc = readFileSync(join(app, "src/lib/i18n.ts"), "utf8");
const keys = new Set([...dictSrc.matchAll(/^\s*"((?:[^"\\]|\\.)*)":/gm)].map((m) => m[1]));
const used = new Set();
const cjk = /[一-鿿]/;
// 间接翻译的:写在对象里、用时再 t() 的(状态名、设置行、提交结果)
const indirect = /(?:label|hint|[A-Z]|push|pull|fetch|starting|ready|exited|missing|disabled):\s*$/;

for (const f of files) {
  if (/i18n\.ts$|phrases\.ts$/.test(f)) continue;
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/\b(?:t|tr)\(\s*"((?:[^"\\]|\\.)*)"/g)) used.add(m[1]);
  const lines = src.split("\n");
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) return;
    // 有意不翻的(示例文字、内部用的 key)行尾写 // i18n-ignore
    if (line.includes("i18n-ignore")) return;
    // t( 换行后才写字符串
    if (/\b(?:t|tr)\(\s*$/.test(lines[i - 1] ?? "")) {
      for (const m of line.matchAll(/^\s*"((?:[^"\\]|\\.)*)"/g)) used.add(m[1]);
      return;
    }
    for (const m of line.matchAll(/"([^"]*[一-鿿][^"]*)"/g)) {
      const before = line.slice(0, m.index);
      if (before.includes("//")) continue;
      if (indirect.test(before)) {
        used.add(m[1]);
        continue;
      }
      if (!/\b(?:t|tr)\(\s*$/.test(before)) console.log(`未包 t(): ${f}:${i + 1}  ${m[0]}`);
    }
  });
}
for (const k of used) if (cjk.test(k) && !keys.has(k)) console.log("缺英文: " + k);
console.log(`对照表 ${keys.size} 条,代码里用到 ${used.size} 条`);
