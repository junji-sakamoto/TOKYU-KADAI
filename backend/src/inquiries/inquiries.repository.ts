import { Injectable } from "@nestjs/common";
import { afterCreated, type Cursor, MESSAGE_PAGE_SIZE } from "../events/cursor.js";
import type { InquiryCategory, InquiryStatus, Prisma } from "../generated/prisma/client.js";
import { type CreatedNotification, insertInquiryReplied } from "../notifications/notifications.sql.js";
import { PrismaService } from "../prisma/prisma.service.js";

const WITH_AUTHOR = { user: { select: { id: true, displayName: true } } } satisfies Prisma.InquiryInclude;

export type InquiryRow = Prisma.InquiryGetPayload<{ include: typeof WITH_AUTHOR }>;

/** 返信。本人の返信のときだけ、書いた人の名前を使う（運営者の名前は返さない） */
export type ReplyRow = Prisma.InquiryReplyGetPayload<{ include: typeof WITH_AUTHOR }>;

/** 最後の返信の日時。運営者のものだけと、全部のもの */
export type LastReplies = { any: Date | null; operator: Date | null };

export type ReplyResult =
  | { kind: "ok"; reply: ReplyRow; notifications: CreatedNotification[] }
  | { kind: "closed" | "gone" };

/** 問い合わせと返信の読み書き（docs/データ設計.md 2.12、2.13。観点表 07 CC-12） */
@Injectable()
export class InquiriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 自分の問い合わせ。新しい順に、21件読む */
  listByUser(userId: bigint, cursor: Cursor | null): Promise<InquiryRow[]> {
    return this.prisma.inquiry.findMany({
      where: { userId, ...afterCreated(cursor) },
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MESSAGE_PAGE_SIZE + 1,
    });
  }

  /** 全員の問い合わせ（運営者の一覧）。その状態のものを、待たせている順（古い順）に、21件読む */
  listByStatus(status: InquiryStatus, cursor: Cursor | null): Promise<InquiryRow[]> {
    return this.prisma.inquiry.findMany({
      where: { status, ...afterCreated(cursor) },
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MESSAGE_PAGE_SIZE + 1,
    });
  }

  /** 状態ごとの件数。1回の集計で数える */
  async counts(): Promise<Record<InquiryStatus, number>> {
    const counts: Record<InquiryStatus, number> = { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 };
    for (const row of await this.prisma.inquiry.groupBy({ by: ["status"], _count: true })) counts[row.status] = row._count;
    return counts;
  }

  findById(id: bigint): Promise<InquiryRow | null> {
    return this.prisma.inquiry.findUnique({ where: { id }, include: WITH_AUTHOR });
  }

  /** 返信を、古い順に全部 */
  replies(inquiryId: bigint): Promise<ReplyRow[]> {
    return this.prisma.inquiryReply.findMany({
      where: { inquiryId },
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  /** いくつかの問い合わせの、最後の返信の日時。まとめて1回で調べる（N+1 を避ける） */
  async lastReplies(ids: bigint[]): Promise<Map<bigint, LastReplies>> {
    const result = new Map<bigint, LastReplies>(ids.map((id) => [id, { any: null, operator: null }]));
    if (ids.length === 0) return result;
    const rows = await this.prisma.inquiryReply.groupBy({
      by: ["inquiryId", "fromOperator"],
      where: { inquiryId: { in: ids } },
      _max: { createdAt: true },
    });
    for (const row of rows) {
      const last = result.get(row.inquiryId);
      const at = row._max.createdAt;
      if (!last || !at) continue;
      if (row.fromOperator) last.operator = at;
      if (!last.any || at > last.any) last.any = at;
    }
    return result;
  }

  create(userId: bigint, input: { category: InquiryCategory; subject: string; body: string }, now: Date): Promise<InquiryRow> {
    return this.prisma.inquiry.create({
      data: { userId, ...input, authorReadAt: now, createdAt: now },
      include: WITH_AUTHOR,
    });
  }

  /** 本人が開いた。「新しい返信」の札を消す */
  async markRead(id: bigint, now: Date): Promise<void> {
    await this.prisma.inquiry.updateMany({ where: { id }, data: { authorReadAt: now } });
  }

  /**
   * 返信する。先に問い合わせの行に鍵をかけて状態を見る（完了にするのと同時でも、どちらかが先になる）。
   * 運営者の返信なら、未対応を「対応中」にし、問い合わせた人に通知を作る（機能定義書 08 4.3）
   */
  reply(inquiryId: bigint, userId: bigint, fromOperator: boolean, body: string): Promise<ReplyResult> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ user_id: bigint; status: InquiryStatus }[]>`
        SELECT user_id, status FROM inquiries WHERE id = ${inquiryId} FOR UPDATE`;
      if (rows.length === 0) return { kind: "gone" };
      if (rows[0].status === "CLOSED") return { kind: "closed" };
      const reply = await tx.inquiryReply.create({
        data: { inquiryId, userId, fromOperator, body, createdAt: new Date() },
        include: WITH_AUTHOR,
      });
      if (!fromOperator) return { kind: "ok", reply, notifications: [] };
      if (rows[0].status === "OPEN") await tx.inquiry.update({ where: { id: inquiryId }, data: { status: "IN_PROGRESS" } });
      const notifications = await insertInquiryReplied(tx, { id: inquiryId, userId: rows[0].user_id });
      return { kind: "ok", reply, notifications };
    });
  }

  /** 状態を変える。ないものは false */
  async setStatus(id: bigint, status: InquiryStatus): Promise<boolean> {
    return (await this.prisma.inquiry.updateMany({ where: { id }, data: { status } })).count > 0;
  }
}
