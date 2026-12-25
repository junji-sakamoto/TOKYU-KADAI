// デモのデータを作る(npm run seed:demo)。docs/データ設計.md 5章。
// 手元の PostgreSQL の中に、ふだんとは別のデータベース(tokytukadai_demo)を作り、そこにだけ入れる。
// もう一度流すと、デモのデータベースを空にして入れ直す。ふだんのデータには触らない。
// 先に npm run build で組み立てておく(package.json の seed:demo が行う)
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../dist/generated/prisma/client.js";
import { DEMO_USERS, seedDemo } from "./demo/seed.ts";
import { assertDemoDatabase, demoDatabaseUrl, demoPassword } from "./demo/target.ts";

async function main() {
  const rootEnv = new URL("../../.env", import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const password = demoPassword(process.env.DEMO_PASSWORD);
  const databaseUrl = demoDatabaseUrl(process.env.DATABASE_URL);

  // データベースがなければ作り、表を最新にする(本番と同じ手順)
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { ...process.env, DATABASE_URL: databaseUrl, DATABASE_CA_FILE: "" },
    stdio: ["ignore", "ignore", "inherit"],
  });

  assertDemoDatabase(databaseUrl);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    const count = await seedDemo(prisma, await bcrypt.hash(password, 10));
    console.log(`デモのデータを作りました：利用者 ${count.users}人、イベント ${count.events}件、申し込み ${count.registrations}件`);
    console.log("ログインできる人(パスワードは、4人とも DEMO_PASSWORD に書いたもの)：");
    for (const user of Object.values(DEMO_USERS)) console.log(`- ${user.email}(${user.displayName})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
