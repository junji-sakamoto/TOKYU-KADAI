// 撮影の舞台：使い捨てのデータベースとサーバー。ふだんのデータベースとサーバー(3000番)には触らない。
// 形は e2e/global-setup.ts と同じ。データは、backend の seed:demo と同じものを入れる
import { type ChildProcess, execFileSync, execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";

/** 手元の docker-compose.yml と同じ版(docs/技術スタック.md 7.1) */
const POSTGRES_IMAGE = "postgres:17.12-alpine";
const PORT = 3200;
export const BASE_URL = `http://127.0.0.1:${PORT}`;
/** 撮影の見本の招待コード(本物ではない。画面に写る) */
export const INVITE_CODE = "DEMO-CODE";
/** 撮影のたびに作る、使い捨てのパスワード */
export const PASSWORD = `demo1${randomBytes(6).toString("hex")}`;

const FRONTEND_DIR = fileURLToPath(new URL("../", import.meta.url));
const BACKEND_DIR = fileURLToPath(new URL("../../backend/", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../dist-demo/app/", import.meta.url));

export type Stage = {
  /** デモのデータを、はじめの状態に戻す */
  reset: () => void;
  close: () => Promise<void>;
};

export async function openStage(): Promise<Stage> {
  execSync("npm run build", { cwd: BACKEND_DIR, stdio: "ignore" });
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", OUT_DIR, "--emptyOutDir"], { cwd: FRONTEND_DIR, stdio: "ignore" });

  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase("tokytukadai_demo")
    .withUsername("demo")
    .withPassword("demo-password")
    .withEnvironment({ TZ: "UTC", PGTZ: "UTC" })
    .start();
  let server: ChildProcess | undefined;
  const close = async () => {
    server?.kill();
    await container.stop();
  };

  try {
    // .env より、ここで渡した値が優先される。本物の秘密の値は使わない
    const env = {
      ...process.env,
      DATABASE_URL: container.getConnectionUri(),
      DATABASE_CA_FILE: "",
      DEMO_PASSWORD: PASSWORD,
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: String(PORT),
      FRONTEND_DIR: OUT_DIR,
      INVITE_CODE,
      JWT_SECRET: randomBytes(32).toString("base64url"),
      ALLOWED_ORIGINS: BASE_URL,
      APP_URL: BASE_URL,
      OPERATOR_EMAILS: "demo-operator@example.com",
      COOKIE_SECURE: "false",
      MAIL_DRIVER: "log",
      THROTTLE_LOGIN_LIMIT: "1000",
    };
    const reset = () => void execFileSync(process.execPath, ["scripts/seed-demo.mjs"], { cwd: BACKEND_DIR, env, stdio: ["ignore", "ignore", "inherit"] });
    reset();
    server = spawn(process.execPath, ["dist/main.js"], { cwd: BACKEND_DIR, env, stdio: ["ignore", "ignore", "inherit"] });
    await waitForHealth(server);
    return { reset, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function waitForHealth(server: ChildProcess): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error(`サーバーが起動の途中で止まりました(終了コード ${server.exitCode})`);
    const ok = await fetch(`${BASE_URL}/api/health`).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("サーバーが30秒たっても動きませんでした");
}
