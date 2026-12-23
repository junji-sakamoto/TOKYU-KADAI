import { Module } from "@nestjs/common";
import { CalendarController } from "./calendar.controller.js";
import { CalendarRepository } from "./calendar.repository.js";
import { CalendarService } from "./calendar.service.js";

/** カレンダー（段階7。docs/機能定義書/07_カレンダー.md） */
@Module({
  controllers: [CalendarController],
  providers: [CalendarRepository, CalendarService],
})
export class CalendarModule {}
