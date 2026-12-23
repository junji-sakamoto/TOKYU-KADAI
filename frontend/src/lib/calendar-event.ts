// カレンダーに出すイベントの形(機能定義書 07 4.2、画面設計 11章)
import type { EventInput } from "@fullcalendar/react";
import type { CalendarItem } from "../api/types";

export const CALENDAR_COLORS: Record<CalendarItem["role"], string> = {
  REGISTERED: "#047857",
  ORGANIZER: "#6d28d9",
  NONE: "#4f46e5",
};
/** 色だけに頼らず、文字でも示す(画面設計 11章) */
const PREFIX: Record<CalendarItem["role"], string> = { REGISTERED: "✓ ", ORGANIZER: "★主催 ", NONE: "" };

/** カレンダーに出すイベントの形にする。中止・下書きは文字でも示す(機能定義書 07 4.2) */
export function toCalendarEvent(item: CalendarItem): EventInput {
  const mark = item.status === "CANCELED" ? "【中止】" : item.status === "DRAFT" ? "【下書き】" : "";
  return {
    id: item.id,
    title: `${PREFIX[item.role]}${mark}${item.title}`,
    start: item.startsAt,
    end: item.endsAt,
    color: CALENDAR_COLORS[item.role],
  };
}
