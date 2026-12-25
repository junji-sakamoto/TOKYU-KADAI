import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { InjectThrottlerStorage, type ThrottlerStorage } from "@nestjs/throttler";
import { ApiError } from "../common/api-error.js";
import type { AuthedRequest } from "./public.decorator.js";

type UserLimit = { limit: number; ttlMs: number };

const USER_LIMIT = "userLimit";

/** 書き込む窓口に付ける上限。窓口ごと、ログインしている人ごとに数える（docs/機能定義書/08_やり取り.md 4.5） */
export const LimitPerUser = (limit: number, per: "minute" | "hour") =>
  SetMetadata(USER_LIMIT, { limit, ttlMs: per === "minute" ? 60_000 : 60 * 60_000 } satisfies UserLimit);

/**
 * ログインしている人ごとの回数の制限。数える仕組みは、ログインの制限（IP アドレスごと。auth.controller.ts）と同じ置き場所を使う。
 * AuthGuard（アプリ全体）のあとに動くので、userId は必ずある
 */
@Injectable()
export class UserThrottleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectThrottlerStorage() private readonly storage: ThrottlerStorage,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<UserLimit | undefined>(USER_LIMIT, context.getHandler());
    if (!rule) return true;
    const { userId } = context.switchToHttp().getRequest<AuthedRequest>();
    const name = `user:${context.getClass().name}.${context.getHandler().name}`;
    const { isBlocked } = await this.storage.increment(`${name}:${String(userId)}`, rule.ttlMs, rule.limit, rule.ttlMs, name);
    if (isBlocked) {
      throw new ApiError(429, "TOO_MANY_REQUESTS", "送った回数が多すぎます。しばらくしてからもう一度お試しください");
    }
    return true;
  }
}
