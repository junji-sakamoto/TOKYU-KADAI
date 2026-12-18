import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Request } from "express";

export const IS_PUBLIC = "isPublic";

/**
 * ログインなしで使える窓口に付ける（docs/機能定義書/01_新規登録とログイン.md 4.6）。
 * 付けていない窓口は、すべてログインが要る（auth.guard.ts）
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** ログインのガードが確かめた人の ID を置いた、頼みごと */
export type AuthedRequest = Request & { userId?: bigint };

/** ログインしている人の ID。ログインが要る窓口（@Public() でないもの）で使う */
export const CurrentUserId = createParamDecorator((_data: unknown, context: ExecutionContext): bigint => {
  const userId = context.switchToHttp().getRequest<AuthedRequest>().userId;
  if (userId === undefined) throw new Error("ログインのガードを通っていない窓口で CurrentUserId を使った");
  return userId;
});
