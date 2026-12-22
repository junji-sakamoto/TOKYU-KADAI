import { Injectable } from "@nestjs/common";
import { type CreatedNotification, insertNotifications } from "../notifications/notifications.sql.js";
import { PrismaService } from "../prisma/prisma.service.js";

/** 申し込めた。新しい参加者数と定員 */
export type Registered = {
  kind: "registered";
  registration: { id: bigint; registeredAt: Date };
  registeredCount: number;
  capacity: number;
  /** 同じトランザクションで作った通知（COMMIT のあとに送る） */
  notifications: CreatedNotification[];
};

/** 申し込めなかった。条件付きの足し算が0件（満席、締め切り、主催者、下書き・中止、ないイベントのどれか） */
export const REJECTED = { kind: "rejected" } as const;
/** すでに申し込み中だった（足し算も取り消した） */
export const ALREADY_REGISTERED = { kind: "alreadyRegistered" } as const;

export type RegisterResult = Registered | typeof REJECTED | typeof ALREADY_REGISTERED;

/** キャンセルできた。新しい参加者数と定員 */
export type Canceled = {
  kind: "canceled";
  registeredCount: number;
  capacity: number;
  notifications: CreatedNotification[];
};

/** キャンセルできなかった理由 */
export type CancelRefusal = "notFound" | "eventCanceled" | "started" | "notRegistered";

export type CancelResult = Canceled | { kind: "refused"; reason: CancelRefusal };

/** トランザクションを取り消すために投げる（外へは出さない） */
class Rollback extends Error {
  constructor(readonly result: RegisterResult) {
    super("rollback");
  }
}

/**
 * 申し込みの読み書き（docs/データ設計.md 4.2、4.3。観点表 01 RR）。
 * **同時に申し込まれても定員を超えない** ことは、ここの SQL が守る。
 * - 参加者数は「条件をすべて満たすときだけ1足す」1つの UPDATE で足す。読んでから足すと、2人が同じ古い値を読んで定員を超える
 * - UPDATE はイベントの行に鍵をかけ、待っていたほかの申し込みは、鍵が外れたあとに新しい値で条件をもう一度判定する（READ COMMITTED）
 * - 申し込みもキャンセルも、先にイベントの行、次に申し込みの行の順に鍵をかける（デッドロックを防ぐ）
 */
@Injectable()
export class RegistrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 申し込む。1つのトランザクションで、参加者数を足し、申し込みの行を作る（キャンセル済みの行があれば戻す） */
  async register(eventId: bigint, userId: bigint, now: Date): Promise<RegisterResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // ① 条件をすべて満たすときだけ、参加者数を1足す
        const updated = await tx.$queryRaw<
          { registered_count: number; capacity: number; title: string; organizer_id: bigint }[]
        >`
          UPDATE events
          SET registered_count = registered_count + 1, updated_at = ${now}
          WHERE id = ${eventId}
            AND status = 'PUBLISHED'
            AND registered_count < capacity
            AND deadline_at > ${now}
            AND organizer_id <> ${userId}
          RETURNING registered_count, capacity, title, organizer_id`;
        if (updated.length === 0) return REJECTED;

        // ② 申し込みの行を作る。キャンセル済みの行があれば、申し込み中に戻す（行は増やさない）
        const inserted = await tx.$queryRaw<{ id: bigint; registered_at: Date }[]>`
          INSERT INTO registrations (event_id, user_id, status, registered_at, updated_at)
          VALUES (${eventId}, ${userId}, 'REGISTERED', ${now}, ${now})
          ON CONFLICT (event_id, user_id) DO UPDATE
            SET status = 'REGISTERED', registered_at = ${now}, canceled_at = NULL, updated_at = ${now}
            WHERE registrations.status = 'CANCELED'
          RETURNING id, registered_at`;
        // 0件なら、すでに申し込み中。投げてトランザクションを取り消し、① の足し算も戻す
        if (inserted.length === 0) throw new Rollback(ALREADY_REGISTERED);

        // ③ 通知の行を作る。本人に「参加の確定」、主催者に「新しい申し込み」（機能定義書 04 4.1、06 4.4）
        const { title, organizer_id: organizerId } = updated[0];
        const notifications = await insertNotifications(tx, [
          { userId, eventId, type: "REGISTRATION_CONFIRMED", eventTitle: title },
          { userId: organizerId, eventId, type: "NEW_REGISTRATION", eventTitle: title, actorId: userId },
        ]);
        return {
          kind: "registered",
          registration: { id: inserted[0].id, registeredAt: inserted[0].registered_at },
          registeredCount: updated[0].registered_count,
          capacity: updated[0].capacity,
          notifications,
        } satisfies Registered;
      });
    } catch (error) {
      if (error instanceof Rollback) return error.result;
      throw error;
    }
  }

  /** キャンセルする。先にイベントの行に鍵をかけ、状態を見てから、申し込みの行と参加者数を変える */
  async cancel(eventId: bigint, userId: bigint, now: Date): Promise<CancelResult> {
    return this.prisma.$transaction(async (tx) => {
      // ① イベントの行に鍵をかける（申し込みと同じ順番にする）
      const events = await tx.$queryRaw<{ status: string; starts_at: Date; title: string; organizer_id: bigint }[]>`
        SELECT status, starts_at, title, organizer_id FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (events.length === 0) return refused("notFound");
      // 中止のあとは、参加者数を残すためキャンセルできない。始まったあともできない（機能定義書 04 4.2）
      if (events[0].status === "CANCELED") return refused("eventCanceled");
      if (events[0].starts_at.getTime() <= now.getTime()) return refused("started");

      // ② 申し込み中の行だけをキャンセルにする
      const canceled = await tx.$queryRaw<{ id: bigint }[]>`
        UPDATE registrations
        SET status = 'CANCELED', canceled_at = ${now}, updated_at = ${now}
        WHERE event_id = ${eventId} AND user_id = ${userId} AND status = 'REGISTERED'
        RETURNING id`;
      if (canceled.length === 0) return refused("notRegistered");

      // ③ 参加者数を1引く
      const updated = await tx.$queryRaw<{ registered_count: number; capacity: number }[]>`
        UPDATE events SET registered_count = registered_count - 1, updated_at = ${now}
        WHERE id = ${eventId}
        RETURNING registered_count, capacity`;
      // ④ 主催者に「キャンセル」の通知を作る（メールは送らない。機能定義書 04 4.2）
      const notifications = await insertNotifications(tx, [
        {
          userId: events[0].organizer_id,
          eventId,
          type: "REGISTRATION_CANCELED",
          eventTitle: events[0].title,
          actorId: userId,
        },
      ]);
      return {
        kind: "canceled",
        registeredCount: updated[0].registered_count,
        capacity: updated[0].capacity,
        notifications,
      };
    });
  }
}

function refused(reason: CancelRefusal): CancelResult {
  return { kind: "refused", reason };
}
