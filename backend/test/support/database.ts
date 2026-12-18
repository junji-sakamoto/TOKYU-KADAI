import type { PrismaService } from "../../src/prisma/prisma.service.js";

/**
 * アプリの表を空にする（docs/テスト設計/00_方針.md 1.1）。テストどうしが影響し合わないよう、テストの前に呼ぶ。
 * _prisma_migrations は残す
 */
export async function truncateAll(prisma: PrismaService): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const names = rows.map((row) => `"${row.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
}
