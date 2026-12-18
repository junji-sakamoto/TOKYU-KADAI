// プロフィール（docs/テスト設計/02_サービス.md 段階1 US、docs/機能定義書/01_新規登録とログイン.md 4.5、7章）
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError } from "../common/api-error.js";
import { parseEnv } from "../common/env.js";
import type { User, UsersRepository } from "./users.repository.js";
import { UsersService } from "./users.service.js";

const NOW = new Date("2027-01-10T00:00:00.000Z");
const user: User = {
  id: 12345678901234567n,
  email: "ops@example.com",
  passwordHash: "$2b$10$hash",
  displayName: "太郎",
  bio: "よろしく",
  createdAt: NOW,
  updatedAt: NOW,
};

let users: { findById: Mock<UsersRepository["findById"]>; updateProfile: Mock<UsersRepository["updateProfile"]> };

function serviceWith(operatorEmails: string): UsersService {
  const env = parseEnv({
    DATABASE_URL: "postgresql://u:p@localhost:5432/db",
    INVITE_CODE: "sample",
    JWT_SECRET: "x".repeat(32),
    OPERATOR_EMAILS: operatorEmails,
  });
  return new UsersService(users as unknown as UsersRepository, env);
}

beforeEach(() => {
  users = {
    findById: vi.fn<UsersRepository["findById"]>().mockResolvedValue(user),
    updateProfile: vi.fn<UsersRepository["updateProfile"]>().mockResolvedValue(user),
  };
});

describe("UsersService", () => {
  // US-01
  it("自分の形には、メールアドレスと運営者かどうかが付く。ID は文字列", () => {
    expect(serviceWith("").toMe(user)).toEqual({
      id: "12345678901234567",
      displayName: "太郎",
      bio: "よろしく",
      email: "ops@example.com",
      isOperator: false,
    });
  });

  // US-02
  it("運営者かどうかは、大文字・小文字を区別せずに決める", () => {
    expect(serviceWith("Ops@Example.com").toMe(user).isOperator).toBe(true);
    expect(serviceWith("other@example.com").toMe(user).isOperator).toBe(false);
  });

  // US-03
  it("表示名と自己紹介の前後の空白を除いて保存する。空白だけの自己紹介は null", async () => {
    await serviceWith("").updateProfile(user.id, { displayName: " 太郎 ", bio: " 　\n" });
    expect(users.updateProfile).toHaveBeenCalledWith(user.id, { displayName: "太郎", bio: null });
  });

  it("プロフィールの入力が決まりに合わなければ VALIDATION_FAILED", async () => {
    const error = (await serviceWith("")
      .updateProfile(user.id, { displayName: "", bio: "あ".repeat(201) })
      .catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.fields).toEqual({
      displayName: ["表示名を入力してください"],
      bio: ["自己紹介は200文字以内で入力してください"],
    });
    expect(users.updateProfile).not.toHaveBeenCalled();
  });

  // US-04
  it("ほかの人の形には、メールアドレスが付かない", async () => {
    const view = await serviceWith("ops@example.com").get(user.id);
    expect(view).toEqual({ id: "12345678901234567", displayName: "太郎", bio: "よろしく" });
  });

  // US-05
  it("いない人は NOT_FOUND", async () => {
    users.findById.mockResolvedValue(null);
    const error = (await serviceWith("").get(9n).catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(404);
    expect(error.code).toBe("NOT_FOUND");
  });
});
