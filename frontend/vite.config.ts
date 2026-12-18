import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { parseApiMode } from "./src/api/mode.ts";

// 画面からの通信をバックエンドへ取り次ぐ(段階0から使う)。ブラウザからは同じサイトに見えるため、Cookieがそのまま届く。
// changeOrigin を true にすると Host が書き換わり、バックエンドの送信元の確認で断られる(RaiseChat と同じ)
const backend = { target: "http://127.0.0.1:3000", changeOrigin: false };

export default defineConfig(({ mode }) => {
  // ダミーと本物のどちらを呼ぶか(CR-004)。環境変数か frontend/.env の VITE_API_MODE。打ち間違いはここで止める
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  const apiMode = parseApiMode(env.VITE_API_MODE);

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        // if で分けるのではなく、ファイルごと入れ替える。
        // ダミーは読み込んだ時点でデータを作るため、if だと本物の形の出力にもダミーが残る(AP-15)
        "@api-impl": fileURLToPath(new URL(`./src/api/${apiMode}-api.ts`, import.meta.url)),
      },
    },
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
  };
});
