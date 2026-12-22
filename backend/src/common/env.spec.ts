// 環境変数のチェック（docs/テスト設計/02_サービス.md 段階0、docs/非機能要件.md 4章）
import { describe, expect, it } from "vitest";
import { parseDatabaseEnv, parseEnv } from "./env.js";

// 見本の値（本物の招待コードや鍵ではない）
const VALID = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  INVITE_CODE: "sample-invite",
  JWT_SECRET: "x".repeat(32),
};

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
    expect(errorOf({ ...VALID, DATABASE_URL: undefined, ...source })).toContain("DATABASE_URL");
  });

  // EV-03
  it.each(["mysql://u:p@localhost/db", "localhost:5432", "abc"])(
    "DATABASE_URL が PostgreSQL の URL でないと起動しない（%s）",
    (url) => {
      expect(errorOf({ ...VALID, DATABASE_URL: url })).toContain("DATABASE_URL");
    },
  );

  it.each(["postgresql://u:p@localhost:5432/db", "postgres://u:p@localhost:5432/db"])(
    "postgresql:// と postgres:// は通る（%s）",
    (url) => {
      expect(parseEnv({ ...VALID, DATABASE_URL: url }).DATABASE_URL).toBe(url);
    },
  );

  it("ユーザー名・パスワード・データベース名が欠けていると、直し方を知らせる", () => {
    expect(errorOf({ ...VALID, DATABASE_URL: "postgresql://localhost:5432/" })).toContain(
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
    const message = errorOf({ ...VALID, DATABASE_URL: "mysql://user:秘密のパスワード@host/db" });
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

describe("parseEnv（段階1：ログイン）", () => {
  // EV-11
  it.each([undefined, "", "  　"])("INVITE_CODE がない・空白だけなら起動しない（%o）。値は文言に出さない", (code) => {
    const message = errorOf({ ...VALID, INVITE_CODE: code });
    expect(message).toContain("INVITE_CODE");
  });

  it("INVITE_CODE の前後の空白を除き、エラーの文言には値を出さない", () => {
    expect(parseEnv({ ...VALID, INVITE_CODE: " abc " }).INVITE_CODE).toBe("abc");
    const message = errorOf({ ...VALID, INVITE_CODE: "秘密の招待コード", JWT_SECRET: "short" });
    expect(message).not.toContain("秘密の招待コード");
    expect(message).not.toContain("short");
  });

  // EV-12
  it("JWT_SECRET は32文字以上（31文字・なしはエラー）", () => {
    expect(parseEnv({ ...VALID, JWT_SECRET: "a".repeat(32) }).JWT_SECRET).toHaveLength(32);
    expect(errorOf({ ...VALID, JWT_SECRET: "a".repeat(31) })).toContain("JWT_SECRET");
    expect(errorOf({ ...VALID, JWT_SECRET: undefined })).toContain("JWT_SECRET");
  });

  // EV-13
  it("COOKIE_SECURE は true／false だけ。書かなければ false", () => {
    expect(parseEnv(VALID).COOKIE_SECURE).toBe(false);
    expect(parseEnv({ ...VALID, COOKIE_SECURE: "true" }).COOKIE_SECURE).toBe(true);
    expect(parseEnv({ ...VALID, COOKIE_SECURE: "false" }).COOKIE_SECURE).toBe(false);
    expect(errorOf({ ...VALID, COOKIE_SECURE: "yes" })).toContain("COOKIE_SECURE");
  });

  // EV-14
  it("ALLOWED_ORIGINS はコンマで区切った URL。書かなければ http://localhost:5173。末尾の / は取る", () => {
    expect(parseEnv(VALID).ALLOWED_ORIGINS).toEqual(["http://localhost:5173"]);
    expect(
      parseEnv({ ...VALID, ALLOWED_ORIGINS: "http://localhost:5173/, https://example.com" }).ALLOWED_ORIGINS,
    ).toEqual(["http://localhost:5173", "https://example.com"]);
    expect(errorOf({ ...VALID, ALLOWED_ORIGINS: "localhost:5173" })).toContain("ALLOWED_ORIGINS");
  });

  // EV-15
  it("OPERATOR_EMAILS はコンマで区切り、小文字にそろえる。書かなければ空", () => {
    expect(parseEnv({ ...VALID, OPERATOR_EMAILS: "Ops@Example.com, b@example.com" }).OPERATOR_EMAILS).toEqual([
      "ops@example.com",
      "b@example.com",
    ]);
    expect(parseEnv(VALID).OPERATOR_EMAILS).toEqual([]);
  });

  // EV-16
  it.each(["THROTTLE_LOGIN_LIMIT", "THROTTLE_REGISTER_LIMIT"] as const)("%s は書かなければ 10。1 は通り、0 と abc はエラー", (key) => {
    expect(parseEnv(VALID)[key]).toBe(10);
    expect(parseEnv({ ...VALID, [key]: "1" })[key]).toBe(1);
    expect(errorOf({ ...VALID, [key]: "0" })).toContain(key);
    expect(errorOf({ ...VALID, [key]: "abc" })).toContain(key);
  });

  // EV-17
  it("ACCESS_TOKEN_TTL_SECONDS は書かなければ 900（15分）", () => {
    expect(parseEnv(VALID).ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(parseEnv({ ...VALID, ACCESS_TOKEN_TTL_SECONDS: "5" }).ACCESS_TOKEN_TTL_SECONDS).toBe(5);
  });

  it("データベースの接続先だけを確かめる関数は、ほかの値がなくても通る", () => {
    expect(parseDatabaseEnv({ DATABASE_URL: VALID.DATABASE_URL })).toEqual({ DATABASE_URL: VALID.DATABASE_URL });
  });
});

describe("parseEnv（段階6：通知）", () => {
  // EV-18
  it("書かなければ、メールはログだけ、APP_URL は http://localhost:5173、合言葉はなし", () => {
    const env = parseEnv(VALID);
    expect(env).toMatchObject({ MAIL_DRIVER: "log", APP_URL: "http://localhost:5173" });
    expect(env.REMINDER_SECRET).toBeUndefined();
  });

  // EV-19
  it("MAIL_DRIVER が resend なら、送り元と API キーが要る。値はエラーの文言に出さない", () => {
    const message = errorOf({ ...VALID, MAIL_DRIVER: "resend" });
    expect(message).toContain("MAIL_FROM");
    expect(message).toContain("RESEND_API_KEY");
    expect(parseEnv({ ...VALID, MAIL_DRIVER: "resend", MAIL_FROM: "a@example.com", RESEND_API_KEY: "re_secret" }).MAIL_DRIVER).toBe("resend");
    expect(errorOf({ ...VALID, MAIL_DRIVER: "smtp" })).toContain("MAIL_DRIVER");
  });

  // EV-20
  it("REMINDER_SECRET は32文字以上。APP_URL の末尾の / は取る", () => {
    expect(errorOf({ ...VALID, REMINDER_SECRET: "short-secret" })).not.toContain("short-secret");
    expect(errorOf({ ...VALID, REMINDER_SECRET: "x".repeat(31) })).toContain("REMINDER_SECRET");
    expect(parseEnv({ ...VALID, REMINDER_SECRET: "x".repeat(32), APP_URL: "https://example.com/" })).toMatchObject({
      REMINDER_SECRET: "x".repeat(32),
      APP_URL: "https://example.com",
    });
  });
});
