import { existsSync } from "node:fs";
import { join } from "node:path";
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { AnnouncementsModule } from "./announcements/announcements.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { CalendarModule } from "./calendar/calendar.module.js";
import { ApiErrorFilter } from "./common/api-error.filter.js";
import { EnvModule } from "./common/env.module.js";
import type { Env } from "./common/env.js";
import { EventsModule } from "./events/events.module.js";
import { FeedbackModule } from "./feedback/feedback.module.js";
import { InquiriesModule } from "./inquiries/inquiries.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";
import { OrganizerModule } from "./organizer/organizer.module.js";
import { QuestionsModule } from "./questions/questions.module.js";
import { RegistrationsModule } from "./registrations/registrations.module.js";
import { UsersModule } from "./users/users.module.js";
import { HealthController } from "./health/health.controller.js";
import { PrismaModule } from "./prisma/prisma.module.js";

/** 組み立てた画面（frontend/dist）を、同じサーバーから配る（docs/技術スタック.md 2章） */
function frontendModule(frontendDir: string): DynamicModule[] {
  // 画面を組み立てていないとき（開発中は Vite が配る）は、何も配らない
  if (!existsSync(join(frontendDir, "index.html"))) return [];
  return [
    ServeStaticModule.forRoot({
      rootPath: frontendDir,
      // /api の下には画面を返さない。ない窓口は 404 の JSON にする（03 窓口 SV-04）
      exclude: ["/api", "/api/{*path}"],
      serveStaticOptions: {
        // assets の中は、中身が変わるとファイル名も変わるので、ブラウザに長く覚えさせる。
        // index.html などは、毎回新しいものがないか確かめさせる
        setHeaders: (response, path) => {
          if (/[\\/]assets[\\/][^\\/]+$/.test(path)) {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      },
    }),
  ];
}

@Module({})
export class AppModule {
  /**
   * @param options.frontendDir 組み立てた画面の置き場所（環境変数 FRONTEND_DIR）
   * @param options.env 確かめ済みの環境変数（env.ts）
   */
  static forRoot(options: { frontendDir: string; env: Env }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        EnvModule.forRoot(options.env),
        PrismaModule,
        AuthModule,
        UsersModule,
        EventsModule,
        RegistrationsModule,
        OrganizerModule,
        NotificationsModule,
        CalendarModule,
        QuestionsModule,
        AnnouncementsModule,
        InquiriesModule,
        FeedbackModule,
        ...frontendModule(options.frontendDir),
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: ApiErrorFilter }],
    };
  }
}
