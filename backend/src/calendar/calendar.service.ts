import { Injectable } from "@nestjs/common";
import { type CalendarRow, CalendarRepository } from "./calendar.repository.js";
import { parseCalendarQuery } from "./calendar.schemas.js";

/** 返すカレンダーのイベントの形（機能定義書 07 7章。カレンダーに要るものだけ。ID は文字列） */
export type CalendarItemView = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: CalendarRow["status"];
  /** 自分との関係。主催していて申し込みもある、ということはない（自分のイベントには申し込めない）が、念のため主催を先に見る */
  role: "ORGANIZER" | "REGISTERED" | "NONE";
};

export type CalendarView = { items: CalendarItemView[]; truncated: boolean };

export function toItem(row: CalendarRow, userId: bigint): CalendarItemView {
  return {
    id: String(row.id),
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    role: row.organizerId === userId ? "ORGANIZER" : row.registrations.length > 0 ? "REGISTERED" : "NONE",
  };
}

/** カレンダー（F-60、F-61。docs/機能定義書/07_カレンダー.md。観点表 02 CLS） */
@Injectable()
export class CalendarService {
  constructor(private readonly calendar: CalendarRepository) {}

  async list(userId: bigint, raw: unknown): Promise<CalendarView> {
    const { from, to, scope } = parseCalendarQuery(raw);
    const { rows, truncated } = await this.calendar.list(userId, from, to, scope);
    return { items: rows.map((row) => toItem(row, userId)), truncated };
  }
}
