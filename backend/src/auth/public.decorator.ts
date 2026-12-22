import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Request } from "express";

export const IS_PUBLIC = "isPublic";

/**
 * ログインなしで使える窓口に付ける（docs/機能定義書/01_新規登録とログイン.md 4.6）。
 * 付けていない窓口は、すべてログインが要る（auth.guard.ts）
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const SKIP_ORIGIN_CHECK = "skipOriginCheck";

/**
 * 送り元（Origin）の確認をしない窓口に付ける。ブラウザからではなく、合言葉で守る窓口だけに使う
 * （リマインダーの窓口。GitHub Actions の curl は Origin を付けない。Cookie を使わないので、なりすましの心配がない）
 */
export const SkipOriginCheck = () => SetMetadata(SKIP_ORIGIN_CHECK, true);

/** ログインのガードが確かめた人の ID を置いた、頼みごと */
export type AuthedRequest = Request & { userId?: bigint };

/** ログインしている人の ID。ログインが要る窓口（@Public() でないもの）で使う */
export const CurrentUserId = createParamDecorator((_data: unknown, context: ExecutionContext): bigint => {
  const userId = context.switchToHttp().getRequest<AuthedRequest>().userId;
  if (userId === undefined) throw new Error("ログインのガードを通っていない窓口で CurrentUserId を使った");
  return userId;
});
