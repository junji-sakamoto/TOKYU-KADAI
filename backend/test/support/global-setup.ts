import { execFileSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

/** 手元の docker-compose.yml と同じ版（docs/技術スタック.md 7.1） */
export const POSTGRES_IMAGE = "postgres:17.12-alpine";

let container: StartedPostgreSqlContainer | undefined;

/**
 * 結合テスト（npm run test:int）の前に、使い捨ての PostgreSQL を Docker で立ち上げる（docs/テスト設計/00_方針.md 1.1）。
 * - ふだん使うデータベース（docker-compose.yml）には触らない
 * - 接続先は環境変数で渡す（.env より環境変数が優先される）
 * - 表は prisma migrate deploy で作る（本番と同じ手順）
 */
export async function setup(): Promise<void> {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase("tokytukadai_test")
    .withUsername("test")
    .withPassword("test-password")
    // 手元と同じく、時間帯を UTC にする
    .withEnvironment({ TZ: "UTC", PGTZ: "UTC" })
    .start();

  process.env.DATABASE_URL = container.getConnectionUri();
  process.env.NODE_ENV = "test";
  migrateDeploy();
}

export async function teardown(): Promise<void> {
  await container?.stop();
}

/** 本番と同じ手順で表を作る。出力を返す（2回目に流したときの確かめに使う。DB-07） */
export function migrateDeploy(): string {
  return execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: process.env,
    encoding: "utf8",
  });
}
