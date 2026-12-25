import { Inject, Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { parseBody } from "../common/validate.js";
import { type User, UsersRepository } from "./users.repository.js";
import { profileSchema } from "./users.schemas.js";

/** 自分の形。メールアドレスと、運営者かどうかが付く（機能定義書 01 7章） */
export type MeView = { id: string; displayName: string; bio: string | null; email: string; isOperator: boolean };

/** ほかの人の形。メールアドレスは付けない */
export type UserView = { id: string; displayName: string; bio: string | null };

/** プロフィール（F-05、F-07。観点表 02 US） */
@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  /** 自分の形にする。ID は文字列で渡す（JSON では大きな整数を正しく扱えないため。データ設計 2.1） */
  toMe(user: User): MeView {
    return {
      id: String(user.id),
      displayName: user.displayName,
      bio: user.bio,
      email: user.email,
      isOperator: this.isOperatorEmail(user.email),
    };
  }

  /** 運営者かどうかは、毎回、環境変数と比べて決める。どちらも小文字にそろえてある（US-02、CM-12） */
  private isOperatorEmail(email: string): boolean {
    return this.env.OPERATOR_EMAILS.includes(email.toLowerCase());
  }

  /** その人が運営者か。運営者だけの操作（問い合わせ。機能定義書 08 2章）で、頼みのたびに確かめる */
  async isOperator(userId: bigint): Promise<boolean> {
    const user = await this.users.findById(userId);
    return user !== null && this.isOperatorEmail(user.email);
  }

  /** ログインしている人。ログインのあとに消えることはないが、念のため、いなければログインし直してもらう */
  async me(userId: bigint): Promise<MeView> {
    const user = await this.users.findById(userId);
    if (!user) throw new ApiError(401, "AUTH_REQUIRED", "ログインしてください");
    return this.toMe(user);
  }

  /** 自分の表示名と自己紹介を直す */
  async updateProfile(userId: bigint, body: unknown): Promise<MeView> {
    const input = parseBody(profileSchema, body);
    const user = await this.users.updateProfile(userId, input);
    if (!user) throw new ApiError(401, "AUTH_REQUIRED", "ログインしてください");
    return this.toMe(user);
  }

  /** ほかの人のプロフィール。メールアドレスは出さない（US-04） */
  async get(id: bigint): Promise<UserView> {
    const user = await this.users.findById(id);
    if (!user) throw new ApiError(404, "NOT_FOUND", "見つかりません");
    return { id: String(user.id), displayName: user.displayName, bio: user.bio };
  }
}
