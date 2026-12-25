import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { EventsService } from "../events/events.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { type Announcement, AnnouncementsRepository } from "./announcements.repository.js";
import { announcementSchema } from "./announcements.schemas.js";

/** 返すお知らせの形（docs/機能定義書/08_やり取り.md 7章） */
export type AnnouncementView = { id: string; title: string; body: string; recipientCount: number; createdAt: string };

/** F-81 主催者からのお知らせ（docs/機能定義書/08_やり取り.md 4.2） */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly announcements: AnnouncementsRepository,
    private readonly events: EventsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** お知らせの一覧。申し込み中の人と主催者だけ。キャンセルした人は見られない */
  async list(viewerId: bigint, eventId: bigint): Promise<{ items: AnnouncementView[] }> {
    const event = await this.events.findVisible(viewerId, eventId);
    if (event.organizerId !== viewerId && !(await this.events.isRegistered(viewerId, eventId))) {
      throw new ApiError(403, "FORBIDDEN", "お知らせは、申し込み中の人と主催者だけが見られます");
    }
    return { items: (await this.announcements.list(eventId)).map(toView) };
  }

  /** お知らせを送る。主催者だけ。アプリの通知とメールは、COMMIT のあとに返事を待たずに送る */
  async send(viewerId: bigint, eventId: bigint, body: unknown): Promise<AnnouncementView> {
    await this.events.findOwn(viewerId, eventId);
    const input = parseBody(announcementSchema, body);
    const result = await this.announcements.send(eventId, input, new Date());
    switch (result.kind) {
      case "gone":
        throw new ApiError(404, "NOT_FOUND", "見つかりません");
      case "notOpen":
        throw new ApiError(409, "EVENT_NOT_OPEN", "このイベントは終わったか中止になったため、送れません");
      case "noRecipients":
        throw new ApiError(409, "NO_RECIPIENTS", "申し込み中の人がいないため、送れません");
      case "ok":
        void this.notifications.deliver(result.notifications, input);
        return toView(result.announcement);
    }
  }
}

function toView(row: Announcement): AnnouncementView {
  return {
    id: String(row.id),
    title: row.title,
    body: row.body,
    recipientCount: row.recipientCount,
    createdAt: row.createdAt.toISOString(),
  };
}
