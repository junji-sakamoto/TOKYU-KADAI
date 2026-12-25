import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDatabaseEnv } from "./env.js";

const BACKEND_DIR = fileURLToPath(new URL("../../", import.meta.url));
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export type DatabaseConnection = {
  /** アプリ（PrismaPg）に渡す設定 */
  app: { connectionString: string; ssl?: { ca: string; rejectUnauthorized: true } };
  /** 表を作る命令（prisma migrate）に渡す接続先 */
  migrationUrl: string;
};

/**
 * データベースへのつなぎ方を、アプリ用と、表を作る命令用に作る（docs/非機能要件.md 6章。RaiseChat から）。
 * DATABASE_CA_FILE（相手が本物かを確かめる証明書）があれば、暗号化してつなぐ。
 * パソコンの外のデータベースには、証明書なしではつながない。パスワードやデータを盗み見られるのを防ぐ。
 */
export function databaseConnection(source: Record<string, string | undefined>): DatabaseConnection {
  const { DATABASE_URL, DATABASE_CA_FILE } = parseDatabaseEnv(source);
  const url = new URL(DATABASE_URL);

  if (!DATABASE_CA_FILE) {
    if (!LOCAL_HOSTS.includes(url.hostname)) {
      throw new Error("パソコンの外のデータベースにつなぐには、DATABASE_CA_FILE に証明書の場所を設定してください（docs/公開の手順.md）");
    }
    return { app: { connectionString: DATABASE_URL }, migrationUrl: DATABASE_URL };
  }

  // URL の中の暗号化の指定は、下の設定より優先され、確かめが弱くなるおそれがあるので取り除く
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("ssl") || key === "uselibpqcompat") url.searchParams.delete(key);
  }
  const connectionString = url.href;

  const caPath = isAbsolute(DATABASE_CA_FILE) ? DATABASE_CA_FILE : join(BACKEND_DIR, DATABASE_CA_FILE);
  // 表を作る命令は別の部品でつなぐので、指定の書き方が違う
  url.searchParams.set("sslmode", "require");
  url.searchParams.set("sslaccept", "strict");
  url.searchParams.set("sslcert", caPath);

  return {
    app: { connectionString, ssl: { ca: readCertificate(caPath), rejectUnauthorized: true } },
    migrationUrl: url.href,
  };
}

function readCertificate(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new Error(`DATABASE_CA_FILE の証明書を読めません。場所を確かめてください: ${path}`);
  }
}
