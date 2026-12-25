import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { UsersModule } from "../users/users.module.js";
import { InquiriesController } from "./inquiries.controller.js";
import { InquiriesRepository } from "./inquiries.repository.js";
import { InquiriesService } from "./inquiries.service.js";

/** 運営への問い合わせ（段階8。docs/機能定義書/08_やり取り.md） */
@Module({
  imports: [NotificationsModule, UsersModule],
  controllers: [InquiriesController],
  providers: [InquiriesRepository, InquiriesService],
})
export class InquiriesModule {}
