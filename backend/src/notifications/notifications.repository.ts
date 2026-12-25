import { Injectable } from "@nestjs/common";
import type { Cursor } from "../events/cursor.js";
import type { NotificationType } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { type CreatedNotification, insertNotifications } from "./notifications.sql.js";

/** 1回に返す件数（機能定義書 06 4.2） */
export const NOTIFICATION_PAGE_SIZE = 20;

/** 一つの通知と、画面に出すのに要るもの */
export type NotificationRow = {
  id: bigint;
  userId: bigint;
  type: NotificationType;
  /** イベントの通知のとき。問い合わせの通知では、下の2つが null で inquiry が入る */
  eventId: bigint | null;
  eventTitle: string | null;
  inquiry: { id: bigint; subject: string } | null;
  readAt: Date | null;
  createdAt: Date;
  actor: { id: bigint; displayName: string } | null;
};

/** メールに書くイベントと宛先 */
export type MailTarget = {
  userId: bigint;
  email: string;
  event: {
    id: bigint;
    title: string;
    startsAt: Date;
    endsAt: Date;
    format: "VENUE" | "ONLINE";
    venue: string | null;
    onlineUrl: string | null;
  };
};

const SELECT_ROW = {
  id: true,
  userId: true,
  type: true,
  eventId: true,
  eventTitle: true,
  inquiry: { select: { id: true, subject: true } },
  readAt: true,
  createdAt: true,
  actor: { select: { id: true, displayName: true } },
} as const;

/** 通知の読み書き（docs/データ設計.md 2.9、3章、4.6。観点表 01 NR） */
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 自分の通知を新しい順に、21件読む（21件目があれば続きがある。キーセット方式） */
  async list(userId: bigint, cursor: Cursor | null): Promise<{ rows: NotificationRow[]; hasMore: boolean }> {
    const after =
      cursor && cursor.order === "new"
        ? { OR: [{ createdAt: { lt: cursor.at } }, { createdAt: cursor.at, id: { lt: cursor.id } }] }
        : {};
    const rows = await this.prisma.notification.findMany({
      where: { userId, ...after },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: NOTIFICATION_PAGE_SIZE + 1,
      select: SELECT_ROW,
    });
    return { rows: rows.slice(0, NOTIFICATION_PAGE_SIZE), hasMore: rows.length > NOTIFICATION_PAGE_SIZE };
  }

  /** 決まった通知を読む（送るときに使う） */
  findByIds(ids: bigint[]): Promise<NotificationRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.prisma.notification.findMany({ where: { id: { in: ids } }, orderBy: { id: "asc" }, select: SELECT_ROW });
  }

  /** 未読の数（部分的な索引 notifications_unread_idx を使う） */
  unreadCount(userId: bigint): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** 何人かの未読の数を、まとめて1回で数える。0件の人も 0 で返す */
  async unreadCounts(userIds: bigint[]): Promise<Map<bigint, number>> {
    const counts = new Map<bigint, number>(userIds.map((id) => [id, 0]));
    if (userIds.length === 0) return counts;
    const rows = await this.prisma.$queryRaw<{ user_id: bigint; unread: number }[]>`
      SELECT user_id, count(*)::int AS unread FROM notifications
      WHERE user_id = ANY(${userIds}::bigint[]) AND read_at IS NULL
      GROUP BY user_id`;
    for (const row of rows) counts.set(row.user_id, row.unread);
    return counts;
  }

  /**
   * 既読にする。**自分の通知だけ** を変える（WHERE user_id = 自分）。
   * ほかの人の通知の ID が混ざっていても、それは変えずに無視する（機能定義書 06 4.2）
   */
  async markRead(userId: bigint, ids: bigint[], now: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.notification.updateMany({
      where: { userId, id: { in: ids }, readAt: null },
      data: { readAt: now },
    });
  }

  /** メールの宛先と、本文に書くイベントの今の情報 */
  async mailTargets(pairs: { userId: bigint; eventId: bigint }[]): Promise<MailTarget[]> {
    if (pairs.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(pairs.map((p) => p.userId))] } },
      select: { id: true, email: true },
    });
    const events = await this.prisma.event.findMany({
      where: { id: { in: [...new Set(pairs.map((p) => p.eventId))] } },
      select: { id: true, title: true, startsAt: true, endsAt: true, format: true, venue: true, onlineUrl: true },
    });
    const emailOf = new Map(users.map((u) => [u.id, u.email]));
    const eventOf = new Map(events.map((e) => [e.id, e]));
    return pairs.flatMap((pair) => {
      const email = emailOf.get(pair.userId);
      const event = eventOf.get(pair.eventId);
      return email && event ? [{ userId: pair.userId, email, event }] : [];
    });
  }

  /**
   * リマインダーの相手を決め、「送った」と記録し、通知の行を作る（データ設計 4.6）。1つのトランザクションで行う。
   * **先に記録してから送る**：同時に2回呼ばれても、reminder_sent_at IS NULL の行は1回しか変わらないので、二度送らない
   */
  claimReminders(now: Date): Promise<CreatedNotification[]> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<{ user_id: bigint; event_id: bigint; title: string }[]>`
        UPDATE registrations r
        SET reminder_sent_at = ${now}, updated_at = ${now}
        FROM events e
        WHERE r.event_id = e.id
          AND r.status = 'REGISTERED'
          AND r.reminder_sent_at IS NULL
          AND e.status = 'PUBLISHED'
          AND e.starts_at > ${now}
          AND e.starts_at <= ${now}::timestamptz + INTERVAL '24 hours'
        RETURNING r.user_id, e.id AS event_id, e.title`;
      return insertNotifications(
        tx,
        claimed.map((row) => ({ userId: row.user_id, eventId: row.event_id, type: "REMINDER", eventTitle: row.title })),
      );
    });
  }
}
