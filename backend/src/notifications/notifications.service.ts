import { timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { decodeCursor, encodeCursor } from "../events/cursor.js";
import { sha256 } from "../auth/tokens.js";
import { type AnnouncementText, announcementMail, MAIL_TYPES, type MailType, mailContent } from "./mail-content.js";
import { MailService } from "./mail.service.js";
import { NotificationsGateway } from "./notifications.gateway.js";
import { type NotificationRow, NotificationsRepository } from "./notifications.repository.js";
import type { CreatedNotification } from "./notifications.sql.js";

/** 返す通知の形（機能定義書 06 7章。ID は文字列） */
export type NotificationView = {
  id: string;
  type: string;
  event: { id: string; title: string } | null;
  inquiry: { id: string; subject: string } | null;
  actor: { id: string; displayName: string } | null;
  read: boolean;
  createdAt: string;
};

export type NotificationListView = { items: NotificationView[]; nextCursor: string | null };

/** 既読にするとき、1回に送れる数 */
export const MAX_READ_IDS = 100;

const ID = /^[1-9]\d{0,17}$/;

export function toView(row: NotificationRow): NotificationView {
  return {
    id: String(row.id),
    type: row.type,
    event: row.eventId !== null ? { id: String(row.eventId), title: row.eventTitle ?? "" } : null,
    inquiry: row.inquiry ? { id: String(row.inquiry.id), subject: row.inquiry.subject } : null,
    actor: row.actor ? { id: String(row.actor.id), displayName: row.actor.displayName } : null,
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * 通知（F-50〜F-55。docs/機能定義書/06_通知.md。観点表 02 NS）。
 * 通知の行は、もとの操作と同じトランザクションで作る（notifications.sql.ts）。ここの deliver は、COMMIT のあとに
 * リアルタイムで送り、メールを送る。送れなくても投げない（もとの操作は取り消さない。要件定義書 5.5）
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger("Notifications");

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly gateway: NotificationsGateway,
    private readonly mail: MailService,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  /** F-55 通知の一覧。新しい順に20件ずつ */
  async list(userId: bigint, cursor: unknown): Promise<NotificationListView> {
    if (cursor !== undefined && typeof cursor !== "string") {
      throw new ApiError(400, "BAD_REQUEST", "続きの印が正しくありません");
    }
    const page = await this.notifications.list(userId, cursor ? decodeCursor(cursor, "new") : null);
    const last = page.rows.at(-1);
    return {
      items: page.rows.map(toView),
      nextCursor: page.hasMore && last ? encodeCursor({ order: "new", at: last.createdAt, id: last.id }) : null,
    };
  }

  /** F-51 未読の数 */
  async unreadCount(userId: bigint): Promise<{ unreadCount: number }> {
    return { unreadCount: await this.notifications.unreadCount(userId) };
  }

  /** F-51 既読にする。自分の通知だけを変え、新しい未読の数を返す */
  async markRead(userId: bigint, body: unknown): Promise<{ unreadCount: number }> {
    const ids = (body as { ids?: unknown } | null)?.ids;
    if (
      typeof body !== "object" ||
      body === null ||
      !Array.isArray(ids) ||
      ids.length > MAX_READ_IDS ||
      !ids.every((id): id is string => typeof id === "string" && ID.test(id))
    ) {
      throw new ApiError(400, "BAD_REQUEST", "送られたデータの形が正しくありません");
    }
    await this.notifications.markRead(userId, ids.map(BigInt), new Date());
    return this.unreadCount(userId);
  }

  /**
   * F-54 リマインダー。合言葉が合えば、24時間以内に始まるイベントの参加者に送る（機能定義書 06 4.5）。
   * 合言葉は timingSafeEqual で比べる（長さが違っても比べられるよう、ハッシュにしてから）
   */
  async sendReminders(authorization: unknown): Promise<{ sent: number }> {
    if (!this.isReminderSecret(authorization)) {
      throw new ApiError(401, "AUTH_REQUIRED", "合言葉が正しくありません");
    }
    const created = await this.notifications.claimReminders(new Date());
    const failed = await this.deliver(created);
    if (failed > 0) this.logger.warn(`リマインダーのメールを送れなかった数: ${String(failed)}`);
    this.logger.log(`リマインダーを送った数: ${String(created.length)}`);
    return { sent: created.length };
  }

  /**
   * COMMIT のあとに送る。リアルタイムで送り、メールを送る種類ならメールも送る。
   * どこで失敗しても投げずにログに残す。送れなかったメールの数を返す
   * @param announcement お知らせの題と本文（ANNOUNCEMENT のメールに書く。通知の行には持たないので、ここで渡す）
   */
  async deliver(created: CreatedNotification[], announcement?: AnnouncementText): Promise<number> {
    if (created.length === 0) return 0;
    try {
      await this.pushRealtime(created);
    } catch (error) {
      this.logger.error(`リアルタイムの通知を送れなかった: ${error instanceof Error ? error.name : "unknown"}`);
    }
    try {
      return await this.sendMails(created, announcement);
    } catch (error) {
      this.logger.error(`メールの準備に失敗した: ${error instanceof Error ? error.name : "unknown"}`);
      return created.filter((n) => MAIL_TYPES.has(n.type)).length;
    }
  }

  private async pushRealtime(created: CreatedNotification[]): Promise<void> {
    const rows = await this.notifications.findByIds(created.map((n) => n.id));
    const counts = await this.notifications.unreadCounts([...new Set(rows.map((r) => r.userId))]);
    for (const row of rows) {
      this.gateway.emitTo(row.userId, { notification: toView(row), unreadCount: counts.get(row.userId) ?? 0 });
    }
  }

  /** メールを1通ずつ送る（Resend の無料枠を超えないため。機能定義書 06 4.3） */
  private async sendMails(created: CreatedNotification[], announcement?: AnnouncementText): Promise<number> {
    // メールを送るのは、イベントの通知だけ（問い合わせの返信は、アプリの中の通知だけ。機能定義書 08 2章）
    const mails = created.flatMap((n) => (MAIL_TYPES.has(n.type) && n.eventId !== null ? [{ ...n, eventId: n.eventId }] : []));
    if (mails.length === 0) return 0;
    const rows = new Map((await this.notifications.findByIds(mails.map((n) => n.id))).map((r) => [r.id, r]));
    const targets = await this.notifications.mailTargets(mails.map((n) => ({ userId: n.userId, eventId: n.eventId })));
    let failed = 0;
    for (const n of mails) {
      const target = targets.find((t) => t.userId === n.userId && t.event.id === n.eventId);
      const row = rows.get(n.id);
      if (!target || !row || (n.type === "ANNOUNCEMENT" && !announcement)) {
        failed += 1;
        continue;
      }
      const title = row.eventTitle ?? target.event.title;
      const content = announcement
        ? announcementMail(title, target.event.id, announcement, this.env.APP_URL)
        : mailContent(n.type as MailType, title, target.event, this.env.APP_URL);
      if (!(await this.mail.send({ ...content, to: target.email, userId: n.userId }))) failed += 1;
    }
    return failed;
  }

  private isReminderSecret(authorization: unknown): boolean {
    const secret = this.env.REMINDER_SECRET;
    if (!secret || typeof authorization !== "string") return false;
    const match = /^Bearer (.+)$/.exec(authorization);
    if (!match) return false;
    return timingSafeEqual(Buffer.from(sha256(match[1]), "hex"), Buffer.from(sha256(secret), "hex"));
  }
}
