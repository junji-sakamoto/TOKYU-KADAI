import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// 画面からの通信をバックエンドへ取り次ぐ(段階0から使う)。ブラウザからは同じサイトに見えるため、Cookieがそのまま届く。
// changeOrigin を true にすると Host が書き換わり、バックエンドの送信元の確認で断られる(RaiseChat と同じ)
const backend = { target: "http://127.0.0.1:3000", changeOrigin: false };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 使用中でも別の番号には変えず、エラーで止める
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": backend,
      "/socket.io": { ...backend, ws: true },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
    unstubGlobals: true,
  },
});
