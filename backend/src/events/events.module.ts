import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { UsersModule } from "../users/users.module.js";
import { EventsController } from "./events.controller.js";
import { EventsRepository } from "./events.repository.js";
import { EventsService } from "./events.service.js";

@Module({
  imports: [UsersModule, NotificationsModule],
  controllers: [EventsController],
  providers: [EventsRepository, EventsService],
  exports: [EventsRepository, EventsService],
})
export class EventsModule {}
