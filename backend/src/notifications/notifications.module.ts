import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { MailService } from "./mail.service.js";
import { NotificationsController, RemindersController } from "./notifications.controller.js";
import { NotificationsGateway } from "./notifications.gateway.js";
import { NotificationsRepository } from "./notifications.repository.js";
import { NotificationsService } from "./notifications.service.js";

/** 通知（段階6。docs/機能定義書/06_通知.md）。イベントと申し込みの処理が、COMMIT のあとに deliver を呼ぶ */
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, RemindersController],
  providers: [NotificationsRepository, NotificationsService, NotificationsGateway, MailService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
