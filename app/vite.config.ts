import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * 修 @xterm/addon-webgl 0.19.0 的字形贴图错乱(上游 master 已修,0.20 正式版出来后删掉这段):
 * 所有终端共用一张字形贴图,贴图满了会把几页合成一页、后面的页往前挪;每个终端按「页的版本号变没变」决定要不要重新传给显卡,
 * 可版本号是每页各自从 0 数的,挪过来的页版本号碰巧和原来那页一样就不传,画字时取的是旧页上的内容,
 * 字变成别的字的碎片(2026-12-15 用户截图:「BUG」的 U、「胡」画成了带红色的乱块)。中文、颜色多(cc)贴图满得快,更容易遇到。
 * 照上游的改法,版本号改成全局递增、不会重复。替换处数对不上(插件升级了)就报错,去看新版修了没有。
 */
function fixWebglAtlasVersion(): Plugin {
  const next = "(globalThis.__kelpadAtlasVersion=(globalThis.__kelpadAtlasVersion||0)+1)";
  return {
    name: "fix-webgl-atlas-version",
    transform(code, id) {
      if (!/@xterm[\\/]addon-webgl[\\/]lib[\\/]addon-webgl\.mjs/.test(id)) return null;
      let n = 0;
      const out = code
        .replace(/([\w$]+)\.version\+\+/g, (_, v) => (n++, `${v}.version=${next}`))
        .replace(/this\.version=0([,;])/g, (_, end) => (n++, `this.version=${next}${end}`));
      if (n !== 5) throw new Error(`fix-webgl-atlas-version: 预期改 5 处,实际 ${n} 处,@xterm/addon-webgl 变了,看看新版修了没有`);
      return { code: out, map: null };
    },
  };
}

// Tauri 开发模式连这个端口(tauri.conf.json 的 devUrl)
export default defineConfig({
  plugins: [react(), fixWebglAtlasVersion()],
  clearScreen: false,
  server: {
    port: 5193,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  // 开发模式预打包的依赖不过插件,webgl 插件不预打包才能改到
  optimizeDeps: { exclude: ["@xterm/addon-webgl"] },
  build: {
    target: "chrome120",
    chunkSizeWarningLimit: 4000,
  },
});
