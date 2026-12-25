import { Module } from "@nestjs/common";
import { EventsModule } from "../events/events.module.js";
import { FeedbackController } from "./feedback.controller.js";
import { FeedbackRepository } from "./feedback.repository.js";
import { FeedbackService } from "./feedback.service.js";

/** 参加後のアンケート（段階8。docs/機能定義書/08_やり取り.md） */
@Module({
  imports: [EventsModule],
  controllers: [FeedbackController],
  providers: [FeedbackRepository, FeedbackService],
})
export class FeedbackModule {}
