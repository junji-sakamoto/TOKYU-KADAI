import { Module } from "@nestjs/common";
import { EventsModule } from "../events/events.module.js";
import { OrganizerController } from "./organizer.controller.js";
import { OrganizerRepository } from "./organizer.repository.js";
import { OrganizerService } from "./organizer.service.js";

/** 主催者の画面（段階5。docs/機能定義書/05_主催者の画面.md） */
@Module({
  imports: [EventsModule],
  controllers: [OrganizerController],
  providers: [OrganizerRepository, OrganizerService],
})
export class OrganizerModule {}
