import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from "@nestjs/common";
import { SkipThrottle, ThrottlerGuard } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { type MeView, UsersService } from "../users/users.service.js";
import { AuthService } from "./auth.service.js";
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from "./cookies.js";
import { CurrentUserId, Public } from "./public.decorator.js";

/** Cookie に入っているリフレッシュトークン */
function refreshTokenOf(request: Request): string | undefined {
  const value: unknown = request.cookies?.[REFRESH_COOKIE];
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** 新規登録とログインの窓口（docs/機能定義書/01_新規登録とログイン.md 7章） */
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  /** F-01 新規登録。1時間に決めた回数まで（招待コードを総当たりで試されないため。4.3） */
  @Public()
  @Post("register")
  @HttpCode(201)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true })
  async register(@Body() body: unknown, @Res({ passthrough: true }) response: Response): Promise<MeView> {
    const session = await this.auth.register(body);
    setAuthCookies(response, session, this.env.COOKIE_SECURE);
    return this.users.toMe(session.user);
  }

  /** F-02 ログイン。1分に決めた回数まで（4.3） */
  @Public()
  @Post("login")
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ register: true })
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response): Promise<MeView> {
    const session = await this.auth.login(body);
    setAuthCookies(response, session, this.env.COOKIE_SECURE);
    return this.users.toMe(session.user);
  }

  /** F-04 トークンの出し直し。失敗したら2つの Cookie を消す */
  @Public()
  @Post("refresh")
  @HttpCode(204)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    try {
      const session = await this.auth.refresh(refreshTokenOf(request));
      setAuthCookies(response, session, this.env.COOKIE_SECURE);
    } catch (error) {
      clearAuthCookies(response, this.env.COOKIE_SECURE);
      throw error;
    }
  }

  /** F-03 ログアウト。アクセストークンが切れていても使える */
  @Public()
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.auth.logout(refreshTokenOf(request));
    clearAuthCookies(response, this.env.COOKIE_SECURE);
  }

  /**
   * F-07 ログイン中のユーザー。ログインのガードを通すので、ログインしていなければ 401
   * （AUTH_REQUIRED、または期限切れの TOKEN_EXPIRED）。画面は 401 で「ログインしていない」と知る
   */
  @Get("me")
  me(@CurrentUserId() userId: bigint): Promise<MeView> {
    return this.users.me(userId);
  }
}
