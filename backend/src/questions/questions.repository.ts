import { Injectable } from "@nestjs/common";
import { afterCreated, type Cursor, MESSAGE_PAGE_SIZE } from "../events/cursor.js";
import { isAcceptingMessages } from "../events/feedback-state.js";
import type { EventStatus, Prisma } from "../generated/prisma/client.js";
import { type CreatedNotification, insertNotifications } from "../notifications/notifications.sql.js";
import { PrismaService } from "../prisma/prisma.service.js";

const WITH_AUTHOR = { user: { select: { id: true, displayName: true } } } satisfies Prisma.QuestionInclude;

export type QuestionRow = Prisma.QuestionGetPayload<{ include: typeof WITH_AUTHOR }>;

/** 書けた。同じトランザクションで作った通知（COMMIT のあとに送る）も返す */
export type Written = { kind: "ok"; question: QuestionRow; notifications: CreatedNotification[] };

/** イベントが、終わった・中止・下書き */
export const NOT_OPEN = { kind: "notOpen" } as const;
/** 書く直前に、イベントか質問が消された */
export const GONE = { kind: "gone" } as const;

type LockedEvent = { organizer_id: bigint; title: string; status: EventStatus; ends_at: Date };

/**
 * 質問の読み書き（docs/データ設計.md 2.10。観点表 07 CC-11、CC-13）。
 * 書く前に、イベントの行に共有の鍵（FOR SHARE）をかけて状態を見る。中止と同時に届いても、
 * 中止のあとの質問・答えは残らない。質問どうしは、お互いを待たない
 */
@Injectable()
export class QuestionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 古い順に、21件読む（21件目があれば続きがある） */
  list(eventId: bigint, cursor: Cursor | null): Promise<QuestionRow[]> {
    return this.prisma.question.findMany({
      where: { eventId, ...afterCreated(cursor) },
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MESSAGE_PAGE_SIZE + 1,
    });
  }

  findById(id: bigint): Promise<QuestionRow | null> {
    return this.prisma.question.findUnique({ where: { id }, include: WITH_AUTHOR });
  }

  /** 質問を書き、主催者に通知を作る */
  ask(eventId: bigint, userId: bigint, body: string, now: Date): Promise<Written | typeof NOT_OPEN | typeof GONE> {
    return this.prisma.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!event) return GONE;
      if (!isAcceptingMessages({ status: event.status, endsAt: event.ends_at }, now)) return NOT_OPEN;
      const question = await tx.question.create({ data: { eventId, userId, body, createdAt: now }, include: WITH_AUTHOR });
      const notifications = await insertNotifications(tx, [
        { userId: event.organizer_id, eventId, type: "QUESTION_POSTED", eventTitle: event.title, actorId: userId },
      ]);
      return { kind: "ok", question, notifications } satisfies Written;
    });
  }

  /** 答えを書く、または直す。質問した人への通知は、初めて答えたときだけ作る（機能定義書 08 4.1） */
  answer(id: bigint, eventId: bigint, answer: string, now: Date): Promise<Written | typeof NOT_OPEN | typeof GONE> {
    return this.prisma.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!event) return GONE;
      if (!isAcceptingMessages({ status: event.status, endsAt: event.ends_at }, now)) return NOT_OPEN;
      // 質問の行に鍵をかける。本人が消すのと同時でも、どちらかが先になる。2回押しても、通知は1回だけ
      const locked = await tx.$queryRaw<{ user_id: bigint; answer: string | null }[]>`
        SELECT user_id, answer FROM questions WHERE id = ${id} FOR UPDATE`;
      if (locked.length === 0) return GONE;
      const question = await tx.question.update({ where: { id }, data: { answer, answeredAt: now }, include: WITH_AUTHOR });
      const notifications =
        locked[0].answer === null
          ? await insertNotifications(tx, [
              { userId: locked[0].user_id, eventId, type: "QUESTION_ANSWERED", eventTitle: event.title },
            ])
          : [];
      return { kind: "ok", question, notifications } satisfies Written;
    });
  }

  /** 質問した本人が消す。答えがつく前だけ（条件付きの DELETE。データ設計 2.10） */
  async deleteUnanswered(id: bigint, userId: bigint): Promise<boolean> {
    return (await this.prisma.question.deleteMany({ where: { id, userId, answer: null } })).count > 0;
  }

  /** 主催者が消す。答えがついていてもよい */
  async delete(id: bigint): Promise<void> {
    await this.prisma.question.deleteMany({ where: { id } });
  }
}

async function lockEvent(tx: Prisma.TransactionClient, eventId: bigint): Promise<LockedEvent | undefined> {
  const rows = await tx.$queryRaw<LockedEvent[]>`
    SELECT organizer_id, title, status, ends_at FROM events WHERE id = ${eventId} FOR SHARE`;
  return rows[0];
}
