import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ApiError } from "../common/api-error.js";
import { AuthService } from "./auth.service.js";
import { ACCESS_COOKIE } from "./cookies.js";
import { type AuthedRequest, IS_PUBLIC } from "./public.decorator.js";

/**
 * ログインのガード（F-06）。アプリ全体に付け、@Public() の窓口だけを通す。
 * Cookie がなければ AUTH_REQUIRED、期限切れ・正しくなければ TOKEN_EXPIRED（画面が出し直しを試す）
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token: unknown = request.cookies?.[ACCESS_COOKIE];
    if (typeof token !== "string" || token === "") {
      throw new ApiError(401, "AUTH_REQUIRED", "ログインしてください");
    }
    request.userId = await this.auth.verifyAccessToken(token);
    return true;
  }
}
