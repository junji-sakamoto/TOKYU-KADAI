import { Injectable } from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { CalendarScope } from "./calendar.schemas.js";

/** 1回に返す件数（機能定義書 07 4.1） */
export const CALENDAR_LIMIT = 500;

/** カレンダーの1件。自分が申し込み中かどうか（registrations が1行あるか）も一緒に読む */
export type CalendarRow = {
  id: bigint;
  title: string;
  startsAt: Date;
  endsAt: Date;
  status: "DRAFT" | "PUBLISHED" | "CANCELED";
  organizerId: bigint;
  registrations: { id: bigint }[];
};

/** カレンダーの読み出し（docs/機能定義書/07_カレンダー.md 4章。観点表 01 CLR） */
@Injectable()
export class CalendarRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 期間に重なるイベント（始まりが期間の終わりより前、終わりが期間の始まりより後）を、開始の早い順に返す。
   * 日をまたぐイベントも、期間に少しでもかかれば出る。500件を超えるかを知るため、1件多く読む。
   * all：公開中だけ（中止と下書きは出さない）。
   * mine：自分が主催するもの（下書き・中止も）と、自分が申し込み中のもの（中止になったものも）
   */
  async list(userId: bigint, from: Date, to: Date, scope: CalendarScope): Promise<{ rows: CalendarRow[]; truncated: boolean }> {
    const overlaps: Prisma.EventWhereInput = { startsAt: { lt: to }, endsAt: { gt: from } };
    const registered: Prisma.RegistrationWhereInput = { userId, status: "REGISTERED" };
    const where: Prisma.EventWhereInput =
      scope === "all"
        ? { ...overlaps, status: "PUBLISHED" }
        : { ...overlaps, OR: [{ organizerId: userId }, { registrations: { some: registered } }] };
    const rows = await this.prisma.event.findMany({
      where,
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        status: true,
        organizerId: true,
        registrations: { where: registered, select: { id: true }, take: 1 },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: CALENDAR_LIMIT + 1,
    });
    return { rows: rows.slice(0, CALENDAR_LIMIT), truncated: rows.length > CALENDAR_LIMIT };
  }
}
