import { Injectable } from "@nestjs/common";
import { afterCreated, type Cursor, MESSAGE_PAGE_SIZE } from "../events/cursor.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";

/** 感想。誰が書いたか（user_id）は、読み出すこともしない（機能定義書 08 4.4） */
export type CommentRow = { id: bigint; rating: number; comment: string | null; createdAt: Date };

/** アンケートの読み書き（docs/データ設計.md 2.14） */
@Injectable()
export class FeedbackRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** 1件作る。もう送っていたら（イベントとユーザーの一意の制約）false。同時に送っても1件だけになる */
  async create(eventId: bigint, userId: bigint, input: { rating: number; comment: string | null }, now: Date): Promise<boolean> {
    try {
      await this.prisma.eventFeedback.create({ data: { eventId, userId, ...input, createdAt: now } });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
      throw error;
    }
  }

  /** 星ごとの数 */
  async distribution(eventId: bigint): Promise<Map<number, number>> {
    const rows = await this.prisma.eventFeedback.groupBy({ by: ["rating"], where: { eventId }, _count: true });
    return new Map(rows.map((row) => [row.rating, row._count]));
  }

  /** 感想のあるものを、新しい順に、21件読む（星だけのものは出さない） */
  comments(eventId: bigint, cursor: Cursor | null): Promise<CommentRow[]> {
    return this.prisma.eventFeedback.findMany({
      where: { eventId, comment: { not: null }, ...afterCreated(cursor) },
      select: { id: true, rating: true, comment: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MESSAGE_PAGE_SIZE + 1,
    });
  }
}
