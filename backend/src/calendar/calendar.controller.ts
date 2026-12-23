import { Controller, Get, Query } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { CalendarService, type CalendarView } from "./calendar.service.js";

/** カレンダーの窓口（docs/機能定義書/07_カレンダー.md 7章）。ログインが要り、読むだけ */
@Controller("calendar")
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  /** F-60 イベントのカレンダー、F-61 自分の予定のカレンダー */
  @Get()
  list(@CurrentUserId() userId: bigint, @Query() query: unknown): Promise<CalendarView> {
    return this.calendar.list(userId, query);
  }
}
