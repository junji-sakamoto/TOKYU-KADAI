import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";
import { databaseConnection } from "./src/common/database-connection.js";

// 接続先は、リポジトリの一番上の .env から読む。公開先とテストでは環境変数を使う（すでにある値は上書きしない）
const rootEnv = new URL("../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // コードを作るだけ（prisma generate）なら接続先は要らないので、なくてもここでは止めない
  datasource: { url: process.env.DATABASE_URL ? databaseConnection(process.env).migrationUrl : "" },
});
