import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 开发模式连这个端口(tauri.conf.json 的 devUrl)
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5193,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "chrome120",
    chunkSizeWarningLimit: 4000,
  },
});
