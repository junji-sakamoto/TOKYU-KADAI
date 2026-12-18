import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./common/configure-app.js";
import { parseEnv } from "./common/env.js";
import { createAppLogger } from "./common/logging/app-logger.js";

/** backend フォルダ（相対パスの基準） */
const BACKEND_DIR = fileURLToPath(new URL("../", import.meta.url));

async function main(): Promise<void> {
  // 接続先などは、リポジトリの一番上の .env から読む。公開先では環境変数を使う（すでにある値は上書きしない）
  const rootEnv = new URL("../../.env", import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const env = parseEnv(process.env);

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot({ frontendDir: resolve(BACKEND_DIR, env.FRONTEND_DIR), env }),
    { bodyParser: false, logger: createAppLogger(env.NODE_ENV) },
  );
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(env.PORT, env.HOST);
  console.log(`イベント予約管理のサーバー: http://localhost:${env.PORT}/api/health`);
}

main().catch((error: NodeJS.ErrnoException) => {
  console.error(
    error.code === "EADDRINUSE"
      ? "番地（ポート）が使われています。ほかに起動しているサーバー（RaiseChat など）を止めてください。"
      : error.message,
  );
  process.exit(1);
});
