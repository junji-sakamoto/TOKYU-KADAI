// 通知の行を作る SQL（docs/データ設計.md 2.9、docs/機能定義書/06_通知.md 4.4）。
// 申し込み・キャンセル・中止・変更と **同じトランザクションの中で** 作るため、トランザクションを受け取る形にする。
// 送る（リアルタイムとメール）のは、COMMIT のあとに NotificationsService.deliver で行う
import type { NotificationType, Prisma } from "../generated/prisma/client.js";

/** 作った通知。COMMIT のあとに送るのに使う */
export type CreatedNotification = { id: bigint; userId: bigint; eventId: bigint | null; type: NotificationType };

/** 1人ずつ決まった相手に送る通知（申し込みの確定、主催者への新しい申し込み・キャンセル、質問と答え） */
export type NotificationInput = {
  userId: bigint;
  eventId: bigint;
  type: NotificationType;
  eventTitle: string;
  actorId?: bigint | null;
};

/** 決まった相手に通知を作る（1回の INSERT） */
export async function insertNotifications(
  tx: Prisma.TransactionClient,
  rows: NotificationInput[],
): Promise<CreatedNotification[]> {
  if (rows.length === 0) return [];
  return tx.notification.createManyAndReturn({
    data: rows.map((row) => ({
      userId: row.userId,
      eventId: row.eventId,
      type: row.type,
      eventTitle: row.eventTitle,
      actorId: row.actorId ?? null,
    })),
    select: { id: true, userId: true, eventId: true, type: true },
  });
}

/** 問い合わせた人に「運営から返信が届いた」の通知を作る（機能定義書 08 4.3）。イベントの通知ではないので、問い合わせにつなぐ */
export async function insertInquiryReplied(
  tx: Prisma.TransactionClient,
  inquiry: { id: bigint; userId: bigint },
): Promise<CreatedNotification[]> {
  return tx.notification.createManyAndReturn({
    data: [{ userId: inquiry.userId, inquiryId: inquiry.id, type: "INQUIRY_REPLIED" }],
    select: { id: true, userId: true, eventId: true, type: true },
  });
}

/**
 * イベントに申し込み中の人全員に、同じ種類の通知を作る（中止・変更・お知らせ。何人いても1回の INSERT … SELECT）。
 * タイトルは、作った時点のイベントのタイトルを写す（あとでタイトルが変わっても、通知の文は変えない）
 */
export async function insertForRegistrants(
  tx: Prisma.TransactionClient,
  eventId: bigint,
  type: Extract<NotificationType, "EVENT_CANCELED" | "EVENT_UPDATED" | "ANNOUNCEMENT">,
  now: Date,
): Promise<CreatedNotification[]> {
  const rows = await tx.$queryRaw<{ id: bigint; user_id: bigint; event_id: bigint }[]>`
    INSERT INTO notifications (user_id, event_id, type, event_title, created_at)
    SELECT r.user_id, e.id, ${type}::notification_type, e.title, ${now}
    FROM registrations r JOIN events e ON e.id = r.event_id
    WHERE r.event_id = ${eventId} AND r.status = 'REGISTERED'
    RETURNING id, user_id, event_id`;
  return rows.map((row) => ({ id: row.id, userId: row.user_id, eventId: row.event_id, type }));
}
