// データベースへのつなぎ方（docs/テスト設計/02_サービス.md 段階9、docs/非機能要件.md 6章）
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { databaseConnection } from "./database-connection.js";

const LOCAL_URL = "postgresql://u:p@localhost:5432/db";
const REMOTE_URL = "postgresql://u:himitsu123@db.example.com:5432/db";
// 見本の中身（本物の証明書ではない）
const CA_TEXT = "sample-certificate";

let folder: string;
let caFile: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "database-connection-"));
  caFile = join(folder, "ca.crt");
  writeFileSync(caFile, CA_TEXT);
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** エラーの文言を取り出す */
function errorOf(source: Record<string, string | undefined>): string {
  try {
    databaseConnection(source);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("エラーにならなかった");
}

describe("databaseConnection", () => {
  // DC-01
  it.each(["localhost", "127.0.0.1", "[::1]"])("手元（%s）は、証明書がなくてもそのままつなぐ", (host) => {
    const url = `postgresql://u:p@${host}:5432/db`;
    expect(databaseConnection({ DATABASE_URL: url })).toEqual({ app: { connectionString: url }, migrationUrl: url });
  });

  // DC-02
  it.each([undefined, ""])("パソコンの外は、証明書がなければつながない（%o）", (value) => {
    expect(errorOf({ DATABASE_URL: REMOTE_URL, DATABASE_CA_FILE: value })).toContain("DATABASE_CA_FILE");
  });

  it("手元に似た名前の外の接続先も、つながない", () => {
    expect(errorOf({ DATABASE_URL: "postgresql://u:p@localhost.example.com:5432/db" })).toContain("DATABASE_CA_FILE");
  });

  // DC-03
  it("証明書があれば、アプリも表を作る命令も、相手を確かめてつなぐ", () => {
    const { app, migrationUrl } = databaseConnection({ DATABASE_URL: REMOTE_URL, DATABASE_CA_FILE: caFile });
    expect(app).toEqual({ connectionString: REMOTE_URL, ssl: { ca: CA_TEXT, rejectUnauthorized: true } });
    const params = new URL(migrationUrl).searchParams;
    expect(Object.fromEntries(params)).toEqual({ sslmode: "require", sslaccept: "strict", sslcert: caFile });
  });

  // DC-04
  it("URL の中の、確かめを弱める指定を取り除き、ほかの指定は残す", () => {
    const { app, migrationUrl } = databaseConnection({
      DATABASE_URL: `${REMOTE_URL}?sslmode=disable&sslaccept=accept_invalid_certs&uselibpqcompat=true&application_name=x`,
      DATABASE_CA_FILE: caFile,
    });
    expect(app.connectionString).toBe(`${REMOTE_URL}?application_name=x`);
    const params = new URL(migrationUrl).searchParams;
    expect(params.getAll("sslmode")).toEqual(["require"]);
    expect(params.getAll("sslaccept")).toEqual(["strict"]);
    expect(params.has("uselibpqcompat")).toBe(false);
  });

  // DC-05
  it("証明書のファイルがなければ、場所を知らせて止まる", () => {
    expect(errorOf({ DATABASE_URL: LOCAL_URL, DATABASE_CA_FILE: join(folder, "none.crt") })).toContain("none.crt");
  });

  // DC-06
  it("エラーの文言に、パスワードを出さない", () => {
    expect(errorOf({ DATABASE_URL: REMOTE_URL })).not.toContain("himitsu123");
    expect(errorOf({ DATABASE_URL: REMOTE_URL, DATABASE_CA_FILE: join(folder, "none.crt") })).not.toContain("himitsu123");
  });
});
