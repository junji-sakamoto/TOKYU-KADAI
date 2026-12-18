// リフレッシュトークンの読み書き（docs/テスト設計/01_リポジトリ.md 段階1 RT、docs/データ設計.md 2.3）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RefreshTokensRepository } from "../src/auth/refresh-tokens.repository.js";
import { sha256 } from "../src/auth/tokens.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";

let prisma: PrismaService;
let tokens: RefreshTokensRepository;
let userId: bigint;
let otherUserId: bigint;

const NOW = new Date("2027-01-10T00:00:00.000Z");
const LATER = new Date(NOW.getTime() + 60_000);

beforeAll(() => {
  prisma = new PrismaService();
  tokens = new RefreshTokensRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  const make = (email: string) =>
    prisma.user.create({ data: { email, passwordHash: "$2b$10$hash", displayName: "見本" } });
  userId = (await make("a@example.com")).id;
  otherUserId = (await make("b@example.com")).id;
});

/** トークンを1つ保存し、そのハッシュを返す */
async function saveToken(options: { user?: bigint; familyId?: string; expiresAt?: Date } = {}): Promise<string> {
  const tokenHash = sha256(randomUUID());
  await tokens.save({
    userId: options.user ?? userId,
    tokenHash,
    familyId: options.familyId ?? randomUUID(),
    expiresAt: options.expiresAt ?? LATER,
  });
  return tokenHash;
}

describe("RefreshTokensRepository", () => {
  // RT-01
  it("使っていないトークンを「使った」にでき、family とユーザーの ID が返る", async () => {
    const familyId = randomUUID();
    const hash = await saveToken({ familyId });
    expect(await tokens.use(hash, NOW)).toEqual({ status: "ok", userId, familyId });
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    expect(row?.usedAt?.toISOString()).toBe(NOW.toISOString());
  });

  // RT-02
  it("同じトークンを同時に2回使っても、成功は1回", async () => {
    const hash = await saveToken();
    const results = await Promise.all([tokens.use(hash, NOW), tokens.use(hash, NOW)]);
    expect(results.map((result) => result.status).sort()).toEqual(["ok", "reused"]);
  });

  // RT-03
  it("使用済みのトークンは「使用済み」と、その family を返す", async () => {
    const familyId = randomUUID();
    const hash = await saveToken({ familyId });
    await tokens.use(hash, NOW);
    expect(await tokens.use(hash, NOW)).toEqual({ status: "reused", familyId });
  });

  // RT-04
  it("知らないトークン、期限ちょうどのトークンは使えない。1ミリ秒前なら使える", async () => {
    expect(await tokens.use(sha256("ない"), NOW)).toEqual({ status: "invalid" });
    const exact = await saveToken({ expiresAt: NOW });
    expect(await tokens.use(exact, NOW)).toEqual({ status: "invalid" });
    const justBefore = await saveToken({ expiresAt: new Date(NOW.getTime() + 1) });
    expect((await tokens.use(justBefore, NOW)).status).toBe("ok");
  });

  // RT-05
  it("同じ family のトークンだけをまとめて消す（ほかの端末とほかの人は残る）", async () => {
    const familyA = randomUUID();
    await saveToken({ familyId: familyA });
    await saveToken({ familyId: familyA });
    const b = await saveToken();
    const c = await saveToken({ user: otherUserId });
    await tokens.deleteFamily(familyA);
    const left = await prisma.refreshToken.findMany({ select: { tokenHash: true } });
    expect(left.map((row) => row.tokenHash).sort()).toEqual([b, c].sort());
  });

  // RT-06
  it("期限の切れた行を消すのは、その人の分だけ", async () => {
    await saveToken({ expiresAt: NOW });
    const valid = await saveToken();
    const others = await saveToken({ user: otherUserId, expiresAt: NOW });
    await tokens.deleteExpired(userId, NOW);
    const left = await prisma.refreshToken.findMany({ select: { tokenHash: true } });
    expect(left.map((row) => row.tokenHash).sort()).toEqual([valid, others].sort());
  });

  // RT-07
  it("ハッシュが重なる行は入らない", async () => {
    const hash = await saveToken();
    await expect(
      tokens.save({ userId, tokenHash: hash, familyId: randomUUID(), expiresAt: LATER }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it("トークンの family を返す。なければ null（ログアウトで使う）", async () => {
    const familyId = randomUUID();
    const hash = await saveToken({ familyId });
    expect(await tokens.familyOf(hash)).toBe(familyId);
    expect(await tokens.familyOf(sha256("ない"))).toBeNull();
  });
});
