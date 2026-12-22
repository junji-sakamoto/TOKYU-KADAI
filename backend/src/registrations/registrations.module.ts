import { Module } from "@nestjs/common";
import { EventsModule } from "../events/events.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { RegistrationsController } from "./registrations.controller.js";
import { RegistrationsRepository } from "./registrations.repository.js";
import { RegistrationsService } from "./registrations.service.js";

/** 申し込み（段階4。docs/機能定義書/04_申し込み.md） */
@Module({
  imports: [EventsModule, NotificationsModule],
  controllers: [RegistrationsController],
  providers: [RegistrationsRepository, RegistrationsService],
})
export class RegistrationsModule {}
