import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ApiError } from "../common/api-error.js";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { SKIP_ORIGIN_CHECK } from "./public.decorator.js";

/** データを変える頼み */
const CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * なりすましの防止（CSRF。docs/機能定義書/01_新規登録とログイン.md 4.8）。
 * データを変える頼みは、Origin の見出しが、許した送り元（ALLOWED_ORIGINS）のどれかと完全に同じときだけ通す。
 * Origin がない頼みも断る。SameSite=Strict の Cookie と、2つを重ねて守る
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(
    @Inject(APP_ENV) private readonly env: Env,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!CHANGING_METHODS.has(request.method)) return true;
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_ORIGIN_CHECK, [context.getHandler(), context.getClass()]);
    if (skip) return true;
    const origin = request.headers.origin;
    if (typeof origin === "string" && this.env.ALLOWED_ORIGINS.includes(origin)) return true;
    throw new ApiError(403, "ORIGIN_NOT_ALLOWED", "この送り元からの操作は受け付けていません");
  }
}
