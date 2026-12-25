import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { readCursor, splitPage } from "../events/cursor.js";
import { EventsService } from "../events/events.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { type QuestionRow, QuestionsRepository, type Written } from "./questions.repository.js";
import { answerSchema, questionSchema } from "./questions.schemas.js";

/** 返す質問の形（docs/機能定義書/08_やり取り.md 7章） */
export type QuestionView = {
  id: string;
  body: string;
  author: { id: string; displayName: string };
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  canDelete: boolean;
};

const NOT_FOUND = () => new ApiError(404, "NOT_FOUND", "見つかりません");

/** F-80 イベントへの質問（docs/機能定義書/08_やり取り.md 4.1） */
@Injectable()
export class QuestionsService {
  constructor(
    private readonly questions: QuestionsRepository,
    private readonly events: EventsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 質問の一覧。そのイベントを見られる人全員が見られる */
  async list(viewerId: bigint, eventId: bigint, cursor: unknown): Promise<{ items: QuestionView[]; nextCursor: string | null }> {
    const event = await this.events.findVisible(viewerId, eventId);
    const page = splitPage(await this.questions.list(eventId, readCursor(cursor, "oldest")), "oldest");
    return { items: page.rows.map((row) => toView(row, viewerId, event.organizerId)), nextCursor: page.nextCursor };
  }

  /** 質問する。主催者以外で、公開中で終わる前 */
  async ask(viewerId: bigint, eventId: bigint, body: unknown): Promise<QuestionView> {
    const event = await this.events.findVisible(viewerId, eventId);
    if (event.organizerId === viewerId) throw new ApiError(403, "FORBIDDEN", "主催者は自分のイベントに質問できません");
    const input = parseBody(questionSchema, body);
    return this.finish(await this.questions.ask(eventId, viewerId, input.body, new Date()), viewerId, event);
  }

  /** 答える、答えを直す。主催者だけ */
  async answer(viewerId: bigint, id: bigint, body: unknown): Promise<QuestionView> {
    const question = await this.find(id);
    const event = await this.events.findOwn(viewerId, question.eventId);
    const input = parseBody(answerSchema, body);
    return this.finish(await this.questions.answer(id, event.id, input.answer, new Date()), viewerId, event);
  }

  /** 消す。主催者はいつでも、質問した本人は答えがつく前だけ */
  async remove(viewerId: bigint, id: bigint): Promise<void> {
    const question = await this.find(id);
    const event = await this.events.findVisible(viewerId, question.eventId);
    if (event.organizerId === viewerId) return this.questions.delete(id);
    if (question.userId !== viewerId) throw new ApiError(403, "FORBIDDEN", "この質問は消せません");
    if (await this.questions.deleteUnanswered(id, viewerId)) return;
    // 消せなかった理由を、読み直して決める。もう消えていれば「見つからない」、残っていれば答えがついている
    await this.find(id);
    throw new ApiError(409, "QUESTION_ALREADY_ANSWERED", "答えがついた質問は消せません");
  }

  private async find(id: bigint): Promise<QuestionRow> {
    const question = await this.questions.findById(id);
    if (!question) throw NOT_FOUND();
    return question;
  }

  private finish(
    result: Written | { kind: "notOpen" | "gone" },
    viewerId: bigint,
    event: Awaited<ReturnType<EventsService["findVisible"]>>,
  ): QuestionView {
    if (result.kind !== "ok") {
      if (result.kind === "gone") throw NOT_FOUND();
      throw new ApiError(409, "EVENT_NOT_OPEN", "このイベントは終わったか中止になったため、送れません");
    }
    // 通知は、COMMIT のあとに返事を待たずに送る
    void this.notifications.deliver(result.notifications);
    return toView(result.question, viewerId, event.organizerId);
  }
}

function toView(row: QuestionRow, viewerId: bigint, organizerId: bigint): QuestionView {
  return {
    id: String(row.id),
    body: row.body,
    author: { id: String(row.user.id), displayName: row.user.displayName },
    answer: row.answer,
    answeredAt: row.answeredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    canDelete: organizerId === viewerId || (row.userId === viewerId && row.answer === null),
  };
}
