// E2E の前の準備と、終わったあとの片付け(docs/テスト設計/06_E2E.md)。
// 1. 使い捨ての PostgreSQL を Docker で立ち上げる(ふだん使う docker-compose.yml のデータベースには触らない)
// 2. 本番と同じ手順(prisma migrate deploy)で表を作る
// 3. 画面を dist-e2e に組み立て、サーバーも組み立てる
// 4. サーバーを起動し、組み立てた画面を配らせる。動くようになるまで待つ
import { type ChildProcess, execFileSync, execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { E2E_ACCESS_TOKEN_TTL_SECONDS, E2E_BASE_URL, E2E_INVITE_CODE, E2E_OPERATOR_EMAIL, E2E_PORT } from "./support/constants.ts";

/** 手元の docker-compose.yml と同じ版(docs/技術スタック.md 7.1) */
const POSTGRES_IMAGE = "postgres:17.12-alpine";

const FRONTEND_DIR = fileURLToPath(new URL("../", import.meta.url));
const BACKEND_DIR = fileURLToPath(new URL("../../backend/", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../dist-e2e/", import.meta.url));

/** 起動を待つ長さ */
const STARTUP_TIMEOUT_MS = 60_000;

export default async function globalSetup(): Promise<() => Promise<void>> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase("tokytukadai_e2e")
    .withUsername("e2e")
    .withPassword("e2e-password")
    .withEnvironment({ TZ: "UTC", PGTZ: "UTC" })
    .start();

  // テストから日時を書き換えられるように、入れ物の番号を渡す(support/database.ts)
  process.env.E2E_DATABASE_CONTAINER = container.getId();

  let server: ChildProcess | undefined;
  const teardown = async () => {
    server?.kill();
    await container.stop();
  };

  try {
    const env = {
      ...process.env,
      DATABASE_URL: container.getConnectionUri(),
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: String(E2E_PORT),
      FRONTEND_DIR: OUT_DIR,
      // ログイン(段階1)。どれも E2E だけの見本の値
      INVITE_CODE: E2E_INVITE_CODE,
      JWT_SECRET: "e2e-jwt-secret-0123456789abcdefghijkl",
      // 画面はこのサーバーから配るので、送り元はこのサーバーの番地
      ALLOWED_ORIGINS: E2E_BASE_URL,
      OPERATOR_EMAILS: E2E_OPERATOR_EMAIL,
      COOKIE_SECURE: "false",
      ACCESS_TOKEN_TTL_SECONDS: String(E2E_ACCESS_TOKEN_TTL_SECONDS),
      // テストごとに登録するので、回数の制限にかからないよう大きくする(制限そのものは窓口のテストで確かめる)
      THROTTLE_LOGIN_LIMIT: "1000",
      THROTTLE_REGISTER_LIMIT: "1000",
    };

    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      cwd: BACKEND_DIR,
      env,
      stdio: "inherit",
    });
    execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", OUT_DIR, "--emptyOutDir"], {
      cwd: FRONTEND_DIR,
      stdio: "inherit",
    });
    // npm は Windows ではそのままでは呼べないので、シェルを通す
    execSync("npm run build", { cwd: BACKEND_DIR, env, stdio: "inherit" });

    server = spawn(process.execPath, ["dist/main.js"], { cwd: BACKEND_DIR, env, stdio: "inherit" });
    await waitForHealth(server);
  } catch (error) {
    await teardown();
    throw error;
  }
  return teardown;
}

/** サーバーが動くようになるまで、health を呼んで待つ */
async function waitForHealth(server: ChildProcess): Promise<void> {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`サーバーが起動の途中で止まりました(終了コード ${server.exitCode})`);
    try {
      const response = await fetch(`${E2E_BASE_URL}/api/health`);
      if (response.ok) return;
    } catch {
      // まだ待ち受けていない
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`サーバーが ${STARTUP_TIMEOUT_MS / 1000} 秒たっても動きませんでした`);
}
