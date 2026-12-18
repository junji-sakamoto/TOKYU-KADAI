// 環境変数のチェック（docs/テスト設計/02_サービス.md 段階0、docs/非機能要件.md 4章）
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const VALID = { DATABASE_URL: "postgresql://u:p@localhost:5432/db" };

/** エラーの文言を取り出す */
function errorOf(source: Record<string, string | undefined>): string {
  try {
    parseEnv(source);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("エラーにならなかった");
}

describe("parseEnv", () => {
  // EV-01
  it("正しい値なら、型の付いた設定を返す", () => {
    const env = parseEnv({ ...VALID, PORT: "3000", NODE_ENV: "development" });
    expect(env).toMatchObject({ DATABASE_URL: VALID.DATABASE_URL, PORT: 3000, NODE_ENV: "development" });
  });

  // EV-02
  it.each([{}, { DATABASE_URL: "" }])("DATABASE_URL がないと起動しない（%o）", (source) => {
    expect(errorOf(source)).toContain("DATABASE_URL");
  });

  // EV-03
  it.each(["mysql://u:p@localhost/db", "localhost:5432", "abc"])(
    "DATABASE_URL が PostgreSQL の URL でないと起動しない（%s）",
    (url) => {
      expect(errorOf({ DATABASE_URL: url })).toContain("DATABASE_URL");
    },
  );

  it.each(["postgresql://u:p@localhost:5432/db", "postgres://u:p@localhost:5432/db"])(
    "postgresql:// と postgres:// は通る（%s）",
    (url) => {
      expect(parseEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
    },
  );

  it("ユーザー名・パスワード・データベース名が欠けていると、直し方を知らせる", () => {
    expect(errorOf({ DATABASE_URL: "postgresql://localhost:5432/" })).toContain(
      "postgresql://ユーザー名:パスワード@接続先:5432/データベース名",
    );
  });

  // EV-04
  it("PORT を書かなければ 3000", () => {
    expect(parseEnv(VALID).PORT).toBe(3000);
  });

  // EV-05
  it.each(["1", "65535"])("PORT の境目：%s は通る", (port) => {
    expect(parseEnv({ ...VALID, PORT: port }).PORT).toBe(Number(port));
  });

  it.each(["0", "65536", "abc", "3000.5"])("PORT の境目：%s はエラー", (port) => {
    expect(errorOf({ ...VALID, PORT: port })).toContain("PORT");
  });

  // EV-06
  it.each(["development", "test", "production"] as const)("NODE_ENV は %s を受け付ける", (nodeEnv) => {
    expect(parseEnv({ ...VALID, NODE_ENV: nodeEnv }).NODE_ENV).toBe(nodeEnv);
  });

  it("NODE_ENV を書かなければ development", () => {
    expect(parseEnv(VALID).NODE_ENV).toBe("development");
  });

  it("NODE_ENV が決めた値でなければエラー", () => {
    expect(errorOf({ ...VALID, NODE_ENV: "prod" })).toContain("NODE_ENV");
  });

  // EV-07
  it("エラーの文言に、値（秘密）を出さない", () => {
    const message = errorOf({ DATABASE_URL: "mysql://user:秘密のパスワード@host/db" });
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("秘密のパスワード");
  });

  // EV-08
  it("足りない項目が2つ以上なら、まとめて知らせる", () => {
    const message = errorOf({ PORT: "abc" });
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("PORT");
  });

  // EV-09
  it("HOST を書かなければ 127.0.0.1（自分のパソコンからだけ受け付ける）", () => {
    expect(parseEnv(VALID).HOST).toBe("127.0.0.1");
    expect(parseEnv({ ...VALID, HOST: "0.0.0.0" }).HOST).toBe("0.0.0.0");
  });

  // EV-10
  it("FRONTEND_DIR を書かなければ ../frontend/dist", () => {
    expect(parseEnv(VALID).FRONTEND_DIR).toBe("../frontend/dist");
  });
});
