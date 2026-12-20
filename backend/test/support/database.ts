import type { PrismaService } from "../../src/prisma/prisma.service.js";

/**
 * マイグレーションで入れる、決まった値の表（カテゴリ。docs/データ設計.md 2.4）。テストでも消さない
 */
const REFERENCE_TABLES = ["_prisma_migrations", "categories"];

/**
 * アプリの表を空にする（docs/テスト設計/00_方針.md 1.1）。テストどうしが影響し合わないよう、テストの前に呼ぶ。
 * _prisma_migrations と、決まった値の表（カテゴリ）は残す
 */
export async function truncateAll(prisma: PrismaService): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const names = rows
    .map((row) => row.tablename)
    .filter((name) => !REFERENCE_TABLES.includes(name))
    .map((name) => `"${name}"`);
  if (names.length === 0) return;
  // 外部キーでつながる表（categories を指す events）もここに入るので、CASCADE で categories までは消えない
  await prisma.$executeRawUnsafe(`TRUNCATE ${names.join(", ")} RESTART IDENTITY`);
}
