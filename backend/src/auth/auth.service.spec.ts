// 新規登録・ログイン・出し直し（docs/テスト設計/02_サービス.md 段階1 AS、docs/機能定義書/01_新規登録とログイン.md 4.1〜4.4）
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import { parseEnv } from "../common/env.js";
import type { RefreshTokensRepository } from "./refresh-tokens.repository.js";
import { DUPLICATE_EMAIL, type User, type UsersRepository } from "../users/users.repository.js";
import { AuthService, BCRYPT_COST } from "./auth.service.js";
import { sha256 } from "./tokens.js";

const SECRET = "unit-test-jwt-secret-0123456789abcdef";
const INVITE = "sample-invite";
const NOW = new Date("2027-01-10T00:00:00.000Z");
const env = parseEnv({
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  INVITE_CODE: INVITE,
  JWT_SECRET: SECRET,
});

const PASSWORD = "abc12345";
let user: User;
let users: {
  create: Mock<UsersRepository["create"]>;
  findByEmail: Mock<UsersRepository["findByEmail"]>;
  findById: Mock<UsersRepository["findById"]>;
};
let tokens: {
  save: Mock<RefreshTokensRepository["save"]>;
  use: Mock<RefreshTokensRepository["use"]>;
  familyOf: Mock<RefreshTokensRepository["familyOf"]>;
  deleteFamily: Mock<RefreshTokensRepository["deleteFamily"]>;
  deleteExpired: Mock<RefreshTokensRepository["deleteExpired"]>;
};
let service: AuthService;

const VALID_SIGNUP = { inviteCode: INVITE, email: "taro@example.com", displayName: "太郎", password: PASSWORD };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  user = {
    id: 1n,
    email: "taro@example.com",
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    displayName: "太郎",
    bio: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  users = {
    create: vi.fn<UsersRepository["create"]>().mockResolvedValue(user),
    findByEmail: vi.fn<UsersRepository["findByEmail"]>().mockResolvedValue(user),
    findById: vi.fn<UsersRepository["findById"]>().mockResolvedValue(user),
  };
  tokens = {
    save: vi.fn<RefreshTokensRepository["save"]>().mockResolvedValue(undefined),
    use: vi.fn<RefreshTokensRepository["use"]>(),
    familyOf: vi.fn<RefreshTokensRepository["familyOf"]>(),
    deleteFamily: vi.fn<RefreshTokensRepository["deleteFamily"]>().mockResolvedValue(undefined),
    deleteExpired: vi.fn<RefreshTokensRepository["deleteExpired"]>().mockResolvedValue(undefined),
  };
  service = new AuthService(
    users as unknown as UsersRepository,
    tokens as unknown as RefreshTokensRepository,
    new JwtService({ secret: SECRET, signOptions: { algorithm: "HS256" } }),
    env,
  );
});
afterEach(() => {
  vi.useRealTimers();
});

/** ApiError の code を取り出す */
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error.code;
    throw error;
  }
  throw new Error("エラーにならなかった");
}

describe("新規登録", () => {
  // AS-01
  it("正しい招待コードで登録でき、2つのトークンを返す。リフレッシュトークンは新しい family で保存する", async () => {
    const session = await service.register(VALID_SIGNUP);
    expect(session.user).toBe(user);
    expect(session.accessToken).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(tokens.save).toHaveBeenCalledWith({
      userId: 1n,
      tokenHash: sha256(session.refreshToken),
      familyId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
  });

  // AS-02
  it("招待コードの前後の空白（全角も）は除いて比べる", async () => {
    await expect(service.register({ ...VALID_SIGNUP, inviteCode: ` 　${INVITE}　 ` })).resolves.toBeDefined();
  });

  // AS-03
  it("招待コードが違えば、メールアドレスの重なりを調べない", async () => {
    users.create.mockResolvedValue(DUPLICATE_EMAIL);
    const error = await service.register({ ...VALID_SIGNUP, inviteCode: "wrong" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("INVITE_CODE_INVALID");
    expect((error as ApiError).fields).toEqual({ inviteCode: ["招待コードが違います"] });
    expect(users.create).not.toHaveBeenCalled();
    expect(users.findByEmail).not.toHaveBeenCalled();
  });

  // AS-04
  it.each(["", "a", "x".repeat(10_000), "😀", undefined, 123])(
    "長さや形の違う招待コード（%o）でも、思いがけないエラーにならない",
    async (inviteCode) => {
      expect(await codeOf(service.register({ ...VALID_SIGNUP, inviteCode }))).toBe("INVITE_CODE_INVALID");
    },
  );

  // AS-05
  it("メールアドレスは、前後の空白を除き小文字にして保存する", async () => {
    await service.register({ ...VALID_SIGNUP, email: "  Taro@Example.COM " });
    expect(users.create).toHaveBeenCalledWith(expect.objectContaining({ email: "taro@example.com" }));
  });

  // AS-06
  it("メールアドレスが重なれば DUPLICATE と、メールアドレスの欄の文言", async () => {
    users.create.mockResolvedValue(DUPLICATE_EMAIL);
    const error = (await service.register(VALID_SIGNUP).catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(409);
    expect(error.code).toBe("DUPLICATE");
    expect(error.fields).toEqual({ email: ["このメールアドレスはすでに登録されています"] });
  });

  // AS-07
  it("パスワードは bcrypt（コスト 10）のハッシュにして保存し、平文は保存しない", async () => {
    await service.register(VALID_SIGNUP);
    const saved = users.create.mock.calls[0][0] as { passwordHash: string };
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(saved.passwordHash).not.toContain(PASSWORD);
    expect(bcrypt.getRounds(saved.passwordHash)).toBe(BCRYPT_COST);
    expect(await bcrypt.compare(PASSWORD, saved.passwordHash)).toBe(true);
  });

  it("入力が決まりに合わなければ VALIDATION_FAILED（招待コードは正しい）", async () => {
    const error = (await service
      .register({ ...VALID_SIGNUP, password: "abc1" })
      .catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.fields?.password).toEqual(["パスワードは8文字以上、72文字以内で入力してください"]);
  });
});

describe("ログイン", () => {
  // AS-08
  it("正しいメールアドレス（大文字まじり）とパスワードでログインでき、新しい family で始まる", async () => {
    const session = await service.login({ email: "Taro@Example.com", password: PASSWORD });
    expect(users.findByEmail).toHaveBeenCalledWith("taro@example.com");
    expect(session.user).toBe(user);
    expect(tokens.save).toHaveBeenCalledWith(expect.objectContaining({ familyId: expect.any(String) }));
  });

  // AS-09
  it("いないメールアドレスでも、パスワード違いでも、同じ答え", async () => {
    const wrongPassword = (await service.login({ email: user.email, password: "wrong999" }).catch((e: unknown) => e)) as ApiError;
    users.findByEmail.mockResolvedValue(null);
    const noUser = (await service.login({ email: "nobody@example.com", password: PASSWORD }).catch((e: unknown) => e)) as ApiError;
    for (const error of [wrongPassword, noUser]) {
      expect(error.status).toBe(401);
      expect(error.code).toBe("LOGIN_FAILED");
    }
    expect(wrongPassword.message).toBe(noUser.message);
  });
});

describe("トークンの出し直し", () => {
  // AS-10
  it("新しいトークンになり、family は引き継ぐ", async () => {
    tokens.use.mockResolvedValue({ status: "ok", userId: 1n, familyId: "family-1" });
    const session = await service.refresh("old-token");
    expect(tokens.use).toHaveBeenCalledWith(sha256("old-token"), NOW);
    expect(session.refreshToken).not.toBe("old-token");
    expect(tokens.save).toHaveBeenCalledWith(expect.objectContaining({ familyId: "family-1" }));
  });

  // AS-11
  it("使用済みのトークンが来たら、その family をすべて消して断る", async () => {
    tokens.use.mockResolvedValue({ status: "reused", familyId: "family-1" });
    expect(await codeOf(service.refresh("old-token"))).toBe("AUTH_REQUIRED");
    expect(tokens.deleteFamily).toHaveBeenCalledWith("family-1");
    expect(tokens.save).not.toHaveBeenCalled();
  });

  // AS-12
  it.each([undefined, ""])("トークンがない（%o）なら断る", async (token) => {
    expect(await codeOf(service.refresh(token))).toBe("AUTH_REQUIRED");
    expect(tokens.use).not.toHaveBeenCalled();
  });

  it("知らない・期限切れのトークンは断り、family は消さない", async () => {
    tokens.use.mockResolvedValue({ status: "invalid" });
    expect(await codeOf(service.refresh("unknown"))).toBe("AUTH_REQUIRED");
    expect(tokens.deleteFamily).not.toHaveBeenCalled();
  });
});

describe("アクセストークン", () => {
  // AS-13
  it("中身はユーザーの ID と期限だけ。15分の1秒前は通り、ちょうどは TOKEN_EXPIRED", async () => {
    const { accessToken } = await service.login({ email: user.email, password: PASSWORD });
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["exp", "iat", "sub"]);
    expect(payload.sub).toBe("1");

    vi.setSystemTime(NOW.getTime() + 15 * 60_000 - 1000);
    expect(await service.verifyAccessToken(accessToken)).toBe(1n);
    vi.setSystemTime(NOW.getTime() + 15 * 60_000);
    expect(await codeOf(service.verifyAccessToken(accessToken))).toBe("TOKEN_EXPIRED");
  });

  // AS-14
  it("別の鍵の署名、書き換え、alg: none は TOKEN_EXPIRED", async () => {
    const { accessToken } = await service.login({ email: user.email, password: PASSWORD });
    const otherKey = await new JwtService({ secret: "another-secret-0123456789abcdefghij" }).signAsync({ sub: "1" });
    const [header, , signature] = accessToken.split(".");
    const tampered = [header, Buffer.from(JSON.stringify({ sub: "2", exp: 9999999999 })).toString("base64url"), signature].join(".");
    const none = [
      Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url"),
      Buffer.from(JSON.stringify({ sub: "1" })).toString("base64url"),
      "",
    ].join(".");
    for (const token of [otherKey, tampered, none, "abc"]) {
      expect(await codeOf(service.verifyAccessToken(token))).toBe("TOKEN_EXPIRED");
    }
  });

  // AS-15
  it("登録・ログイン・出し直しのどれでも、その人の期限切れの行を消す", async () => {
    tokens.use.mockResolvedValue({ status: "ok", userId: 1n, familyId: "family-1" });
    await service.register(VALID_SIGNUP);
    await service.login({ email: user.email, password: PASSWORD });
    await service.refresh("old-token");
    expect(tokens.deleteExpired).toHaveBeenCalledTimes(3);
    expect(tokens.deleteExpired).toHaveBeenCalledWith(1n, NOW);
  });
});

describe("ログアウト", () => {
  // AS-16
  it("そのログインの family だけを消す。トークンがない・知らないときもエラーにしない", async () => {
    tokens.familyOf.mockResolvedValueOnce("family-1").mockResolvedValueOnce(null);
    await service.logout("token");
    expect(tokens.deleteFamily).toHaveBeenCalledWith("family-1");
    await expect(service.logout("unknown")).resolves.toBeUndefined();
    await expect(service.logout(undefined)).resolves.toBeUndefined();
    expect(tokens.deleteFamily).toHaveBeenCalledTimes(1);
  });
});
