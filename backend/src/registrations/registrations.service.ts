import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { type EventRow, EventsRepository } from "../events/events.repository.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { type CancelRefusal, RegistrationsRepository } from "./registrations.repository.js";

/** 申し込んだときの返事（機能定義書 04 7章） */
export type RegisterView = {
  registration: { id: string; eventId: string; status: "REGISTERED"; registeredAt: string };
  registeredCount: number;
  remainingSeats: number;
};

/** キャンセルしたときの返事（機能定義書 04 7章） */
export type CancelView = { registeredCount: number; remainingSeats: number };

const NOT_FOUND = () => new ApiError(404, "NOT_FOUND", "見つかりません");

/** キャンセルを断る理由と返事（機能定義書 04 4.2、5章） */
const CANCEL_ERRORS: Record<CancelRefusal, () => ApiError> = {
  notFound: NOT_FOUND,
  eventCanceled: () => new ApiError(409, "EVENT_NOT_OPEN", "このイベントは申し込みを受け付けていません"),
  started: () => new ApiError(409, "DEADLINE_PASSED", "開始したイベントはキャンセルできません"),
  notRegistered: () => new ApiError(409, "NOT_REGISTERED", "このイベントには申し込んでいません"),
};

/**
 * 申し込む（F-30、F-32、F-33）とキャンセルする（F-31）。観点表 02 RS。
 * 定員の判定はデータベースの条件付きの UPDATE だけが行う（registrations.repository.ts）。
 * ここでは、申し込めなかったときにイベントを読み直して、断る理由を1つ決める
 */
@Injectable()
export class RegistrationsService {
  constructor(
    private readonly registrations: RegistrationsRepository,
    private readonly events: EventsRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async register(userId: bigint, eventId: bigint): Promise<RegisterView> {
    const now = new Date();
    const result = await this.registrations.register(eventId, userId, now);
    if (result.kind === "registered") {
      // 参加の確定と主催者への通知、確定のメールは、COMMIT のあとに返事を待たずに送る（機能定義書 04 4.1）。
      // 送れなくても、申し込みは取り消さない（deliver は投げない）
      void this.notifications.deliver(result.notifications);
      return {
        registration: {
          id: String(result.registration.id),
          eventId: String(eventId),
          status: "REGISTERED",
          registeredAt: result.registration.registeredAt.toISOString(),
        },
        registeredCount: result.registeredCount,
        remainingSeats: result.capacity - result.registeredCount,
      };
    }
    if (result.kind === "alreadyRegistered") throw alreadyRegistered();
    throw await this.whyRejected(userId, eventId, now);
  }

  async cancel(userId: bigint, eventId: bigint): Promise<CancelView> {
    // ほかの人の下書きは、あること自体を知らせない（申し込みの判定と同じ 404）
    const row = await this.events.findById(eventId);
    if (!row || (row.status === "DRAFT" && row.organizerId !== userId)) throw NOT_FOUND();
    const result = await this.registrations.cancel(eventId, userId, new Date());
    if (result.kind === "refused") throw CANCEL_ERRORS[result.reason]();
    // 主催者への通知は、COMMIT のあとに送る（機能定義書 04 4.2）
    void this.notifications.deliver(result.notifications);
    return { registeredCount: result.registeredCount, remainingSeats: result.capacity - result.registeredCount };
  }

  /**
   * 条件付きの足し算が0件だったとき、イベントを読み直して理由を決める。上から順に判定する（機能定義書 04 4.1 の表）。
   * 読み直すまでのあいだに誰かがキャンセルして席が空いても、申し込んだ時点では満席だったので「満席」にする
   */
  private async whyRejected(userId: bigint, eventId: bigint, now: Date): Promise<ApiError> {
    const row: EventRow | null = await this.events.findById(eventId);
    if (!row || (row.status === "DRAFT" && row.organizerId !== userId)) return NOT_FOUND();
    if (row.organizerId === userId) {
      return new ApiError(409, "OWN_EVENT", "自分が主催するイベントには申し込めません");
    }
    if (row.status !== "PUBLISHED") {
      return new ApiError(409, "EVENT_NOT_OPEN", "このイベントは申し込みを受け付けていません");
    }
    if (row.deadlineAt.getTime() <= now.getTime()) {
      return new ApiError(409, "DEADLINE_PASSED", "申込の締め切りを過ぎました");
    }
    const registered = await this.events.registeredEventIds(userId, [eventId]);
    if (registered.has(eventId)) return alreadyRegistered();
    return new ApiError(409, "EVENT_FULL", "満席になったため申し込めませんでした");
  }
}

function alreadyRegistered(): ApiError {
  return new ApiError(409, "ALREADY_REGISTERED", "すでに申し込んでいます");
}
