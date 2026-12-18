// 最初のマイグレーションとデータベースの設定（docs/テスト設計/01_リポジトリ.md 段階0）。
// 使い捨ての PostgreSQL に、global-setup.ts が prisma migrate deploy を流したあとで確かめる
import { readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { migrateDeploy } from "./support/global-setup.js";

let prisma: PrismaService;
beforeAll(() => {
  prisma = new PrismaService();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("最初のマイグレーション", () => {
  // DB-01
  it("空のデータベースに最後まで流せて、すべてが「済み」で記録されている", async () => {
    const folders = readdirSync(new URL("../prisma/migrations", import.meta.url), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const rows = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
      SELECT migration_name, finished_at FROM _prisma_migrations`;
    expect(rows.map((row) => row.migration_name).sort()).toEqual(folders.sort());
    expect(rows.every((row) => row.finished_at !== null)).toBe(true);
  });

  // DB-02
  it("pg_trgm が入っている", async () => {
    const rows = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(rows).toHaveLength(1);
  });

  // DB-03
  it("public のすべての表で RLS が有効（表を足して RLS を忘れたら、ここで落ちる）", async () => {
    const rows = await prisma.$queryRaw<{ relname: string }[]>`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_prisma_migrations'
        AND NOT c.relrowsecurity`;
    expect(rows.map((row) => row.relname)).toEqual([]);
  });

  // DB-04
  it("RLS の許可のルールを作っていない", async () => {
    const rows = await prisma.$queryRaw<{ policyname: string }[]>`
      SELECT policyname FROM pg_policies WHERE schemaname = 'public'`;
    expect(rows).toEqual([]);
  });

  // DB-07
  it("マイグレーションを2回流しても壊れない", () => {
    expect(migrateDeploy()).toContain("No pending migrations to apply");
  });
});

describe("日時の扱い", () => {
  // DB-05
  it("データベースの時間帯の設定が UTC", async () => {
    const rows = await prisma.$queryRaw<{ TimeZone: string }[]>`SHOW timezone`;
    expect(rows[0].TimeZone).toBe("UTC");
  });

  // DB-06
  it("timestamptz に入れて読み直しても、同じ時刻（日本時間の1月10日 0時）", async () => {
    const value = new Date("2027-01-09T15:00:00.000Z");
    // 一時的な表は1つの接続の中だけで見えるので、トランザクションの中で作って読む
    const read = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE tz_check (at timestamptz NOT NULL) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO tz_check (at) VALUES (${value})`;
      return tx.$queryRaw<{ at: Date }[]>`SELECT at FROM tz_check`;
    });
    expect(read[0].at.toISOString()).toBe("2027-01-09T15:00:00.000Z");
  });
});
