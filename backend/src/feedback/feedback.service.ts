import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { readCursor, splitPage } from "../events/cursor.js";
import { EventsService } from "../events/events.service.js";
import { isFeedbackOpen } from "../events/feedback-state.js";
import { FeedbackRepository } from "./feedback.repository.js";
import { feedbackSchema } from "./feedback.schemas.js";

/** 主催者に返すアンケートの結果（docs/機能定義書/08_やり取り.md 7章）。誰が書いたかは入れない */
export type FeedbackSummaryView = {
  count: number;
  /** 小数第1位まで。0件なら null */
  average: number | null;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  items: { id: string; rating: number; comment: string | null; createdAt: string }[];
  nextCursor: string | null;
};

/** F-83 参加後のアンケート（docs/機能定義書/08_やり取り.md 4.4） */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly feedback: FeedbackRepository,
    private readonly events: EventsService,
  ) {}

  /** 送る。申し込み中のままの人が、終わってから30日のあいだに、1回だけ */
  async send(viewerId: bigint, eventId: bigint, body: unknown): Promise<void> {
    const event = await this.events.findVisible(viewerId, eventId);
    if (event.organizerId === viewerId || !(await this.events.isRegistered(viewerId, eventId))) {
      throw new ApiError(403, "FORBIDDEN", "アンケートは、参加した人だけが送れます");
    }
    const input = parseBody(feedbackSchema, body);
    const now = new Date();
    if (!isFeedbackOpen(event, now)) {
      throw new ApiError(409, "FEEDBACK_NOT_OPEN", "アンケートは、イベントが終わってから30日のあいだだけ送れます");
    }
    if (!(await this.feedback.create(eventId, viewerId, input, now))) {
      throw new ApiError(409, "FEEDBACK_ALREADY_SENT", "このイベントのアンケートは送信済みです");
    }
  }

  /** 結果。主催者だけ */
  async summary(viewerId: bigint, eventId: bigint, cursor: unknown): Promise<FeedbackSummaryView> {
    await this.events.findOwn(viewerId, eventId);
    const [counts, rows] = await Promise.all([
      this.feedback.distribution(eventId),
      this.feedback.comments(eventId, readCursor(cursor, "new")),
    ]);
    const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    let count = 0;
    let sum = 0;
    for (const [rating, n] of counts) {
      distribution[String(rating) as keyof typeof distribution] = n;
      count += n;
      sum += rating * n;
    }
    const page = splitPage(rows, "new");
    return {
      count,
      average: count > 0 ? Math.round((sum / count) * 10) / 10 : null,
      distribution,
      items: page.rows.map((row) => ({
        id: String(row.id),
        rating: row.rating,
        comment: row.comment,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    };
  }
}
