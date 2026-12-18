// ユーザーの読み書き（docs/テスト設計/01_リポジトリ.md 段階1 UR、docs/データ設計.md 2.2）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "../src/generated/prisma/client.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { DUPLICATE_EMAIL, UsersRepository } from "../src/users/users.repository.js";
import { truncateAll } from "./support/database.js";

let prisma: PrismaService;
let users: UsersRepository;

beforeAll(() => {
  prisma = new PrismaService();
  users = new UsersRepository(prisma);
});
afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(async () => {
  await truncateAll(prisma);
});

const TARO = { email: "taro@example.com", passwordHash: "$2b$10$hash", displayName: "太郎" };

describe("UsersRepository", () => {
  // UR-01
  it("ユーザーを作って、メールアドレスで探せる", async () => {
    const created = await users.create(TARO);
    if (created === DUPLICATE_EMAIL) throw new Error("重なった");
    const found = await users.findByEmail("taro@example.com");
    expect(found?.id).toBe(created.id);
    expect(typeof created.id).toBe("bigint");
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);
  });

  // UR-02
  it("同じメールアドレスでは作れない", async () => {
    await users.create(TARO);
    expect(await users.create({ ...TARO, displayName: "別の人" })).toBe(DUPLICATE_EMAIL);
    expect(await prisma.user.count()).toBe(1);
  });

  // UR-03
  it("同じメールアドレスで同時に作っても、1人だけ", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => users.create(TARO)));
    expect(results.filter((result) => result !== DUPLICATE_EMAIL)).toHaveLength(1);
    expect(results.filter((result) => result === DUPLICATE_EMAIL)).toHaveLength(4);
    expect(await prisma.user.count()).toBe(1);
  });

  // UR-04
  it("表示名と自己紹介の長さの上限を、データベースも守る（絵文字も1文字）", async () => {
    const ok = await users.create({ ...TARO, displayName: "😀".repeat(30) });
    if (ok === DUPLICATE_EMAIL) throw new Error("重なった");
    await expect(users.create({ ...TARO, email: "b@example.com", displayName: "あ".repeat(31) })).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
    expect(await users.updateProfile(ok.id, { displayName: "太郎", bio: "😀".repeat(200) })).not.toBeNull();
    await expect(users.updateProfile(ok.id, { displayName: "太郎", bio: "あ".repeat(201) })).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  // UR-05
  it("プロフィールを直すと updated_at が進み、created_at は変わらない", async () => {
    const created = await users.create(TARO);
    if (created === DUPLICATE_EMAIL) throw new Error("重なった");
    await new Promise((resolve) => setTimeout(resolve, 10));
    const updated = await users.updateProfile(created.id, { displayName: "花子", bio: "よろしく" });
    expect(updated).toMatchObject({ displayName: "花子", bio: "よろしく" });
    expect(updated!.updatedAt.getTime()).toBeGreaterThan(created.updatedAt.getTime());
    expect(updated!.createdAt.getTime()).toBe(created.createdAt.getTime());
  });

  // UR-06
  it("自己紹介を空（null）にできる", async () => {
    const created = await users.create(TARO);
    if (created === DUPLICATE_EMAIL) throw new Error("重なった");
    await users.updateProfile(created.id, { displayName: "太郎", bio: "あり" });
    expect((await users.updateProfile(created.id, { displayName: "太郎", bio: null }))?.bio).toBeNull();
  });

  it("いない人のプロフィールは直せない（null）", async () => {
    expect(await users.updateProfile(999n, { displayName: "太郎", bio: null })).toBeNull();
  });
});
