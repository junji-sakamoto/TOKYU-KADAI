import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import type { Request } from "express";
import { clientIp } from "../common/client-ip.js";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { UsersModule } from "../users/users.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { OriginGuard } from "./origin.guard.js";
import { RefreshTokensRepository } from "./refresh-tokens.repository.js";

/**
 * 新規登録とログイン（docs/機能定義書/01_新規登録とログイン.md）。
 * アプリ全体に、送り元の確認（OriginGuard）とログインのガード（AuthGuard）を、この順で付ける
 */
@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [APP_ENV],
      useFactory: (env: Env) => ({ secret: env.JWT_SECRET, signOptions: { algorithm: "HS256" } }),
    }),
    // 回数の制限（4.3）。数えるのは、窓口に @UseGuards(ThrottlerGuard) を付けたものだけ（auth.controller.ts）
    ThrottlerModule.forRootAsync({
      inject: [APP_ENV],
      useFactory: (env: Env) => ({
        // 接続元の IP アドレスごとに数える
        getTracker: (request) => clientIp(request as Request, env.NODE_ENV),
        throttlers: [
          { name: "login", ttl: 60_000, limit: env.THROTTLE_LOGIN_LIMIT },
          { name: "register", ttl: 60 * 60_000, limit: env.THROTTLE_REGISTER_LIMIT },
        ],
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    RefreshTokensRepository,
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  // リアルタイムの通知の接続でも、同じやり方でアクセストークンを確かめる（notifications.gateway.ts）
  exports: [AuthService],
})
export class AuthModule {}
