import { Module } from "@nestjs/common";
import { EventsModule } from "../events/events.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { AnnouncementsController } from "./announcements.controller.js";
import { AnnouncementsRepository } from "./announcements.repository.js";
import { AnnouncementsService } from "./announcements.service.js";

/** 主催者からのお知らせ（段階8。docs/機能定義書/08_やり取り.md） */
@Module({
  imports: [EventsModule, NotificationsModule],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsRepository, AnnouncementsService],
})
export class AnnouncementsModule {}
