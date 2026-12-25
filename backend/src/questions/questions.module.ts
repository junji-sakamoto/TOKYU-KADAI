import { Module } from "@nestjs/common";
import { EventsModule } from "../events/events.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { QuestionsController } from "./questions.controller.js";
import { QuestionsRepository } from "./questions.repository.js";
import { QuestionsService } from "./questions.service.js";

/** イベントへの質問（段階8。docs/機能定義書/08_やり取り.md） */
@Module({
  imports: [EventsModule, NotificationsModule],
  controllers: [QuestionsController],
  providers: [QuestionsRepository, QuestionsService],
})
export class QuestionsModule {}
