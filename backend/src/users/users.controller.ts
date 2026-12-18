import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { CurrentUserId } from "../auth/public.decorator.js";
import { type MeView, type UserView, UsersService } from "./users.service.js";

/** ID の形（正の整数。BIGINT に収まる 18桁まで） */
const ID_PATTERN = /^[1-9]\d{0,17}$/;

/** プロフィールの窓口（docs/機能定義書/01_新規登録とログイン.md 7章。どれもログインが要る） */
@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** F-05 自分のプロフィールを直す */
  @Patch("me/profile")
  updateProfile(@CurrentUserId() userId: bigint, @Body() body: unknown): Promise<MeView> {
    return this.users.updateProfile(userId, body);
  }

  /** F-05 ほかの人のプロフィール。ID の形が違えば 400（観点表 03 PR-04） */
  @Get("users/:id")
  get(@Param("id") id: string): Promise<UserView> {
    if (!ID_PATTERN.test(id)) throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
    return this.users.get(BigInt(id));
  }
}
