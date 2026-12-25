import { Injectable } from "@nestjs/common";
import { isAcceptingMessages } from "../events/feedback-state.js";
import type { Announcement, EventStatus } from "../generated/prisma/client.js";
import { type CreatedNotification, insertForRegistrants } from "../notifications/notifications.sql.js";
import { PrismaService } from "../prisma/prisma.service.js";

export type { Announcement };

export type SendResult =
  | { kind: "ok"; announcement: Announcement; notifications: CreatedNotification[] }
  | { kind: "notOpen" | "noRecipients" | "gone" };

/** お知らせの読み書き（docs/データ設計.md 2.11。観点表 07 CC-10） */
@Injectable()
export class AnnouncementsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 新しい順 */
  list(eventId: bigint): Promise<Announcement[]> {
    return this.prisma.announcement.findMany({ where: { eventId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  }

  /**
   * お知らせと、申し込み中の人全員への通知を、1つのトランザクションで作る。
   * 先にイベントの行に鍵をかける（申し込み・キャンセル・中止と同じ順番）。同時に届いても、
   * 送った人数と通知の数が食い違わず、中止のあとには送られない
   */
  send(eventId: bigint, input: { title: string; body: string }, now: Date): Promise<SendResult> {
    return this.prisma.$transaction(async (tx) => {
      const events = await tx.$queryRaw<{ status: EventStatus; ends_at: Date }[]>`
        SELECT status, ends_at FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (events.length === 0) return { kind: "gone" };
      if (!isAcceptingMessages({ status: events[0].status, endsAt: events[0].ends_at }, now)) return { kind: "notOpen" };
      const notifications = await insertForRegistrants(tx, eventId, "ANNOUNCEMENT", now);
      if (notifications.length === 0) return { kind: "noRecipients" };
      const announcement = await tx.announcement.create({
        data: { eventId, ...input, recipientCount: notifications.length, createdAt: now },
      });
      return { kind: "ok", announcement, notifications };
    });
  }
}
