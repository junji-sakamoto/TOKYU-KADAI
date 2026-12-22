import { Injectable } from "@nestjs/common";
import { EventsService } from "../events/events.service.js";
import { participantsCsv } from "./csv.js";
import { type DailyCount, fillDaily } from "./daily.js";
import { OrganizerRepository, type ParticipantRow } from "./organizer.repository.js";

/** 参加者の形（機能定義書 05 7章）。メールアドレスは返さない */
export type ParticipantView = {
  user: { id: string; displayName: string };
  registeredAt: string;
  canceledAt: string | null;
};

export type ParticipantsView = { registered: ParticipantView[]; canceled: ParticipantView[] };

export type StatsView = {
  registeredCount: number;
  canceledCount: number;
  capacity: number;
  fillRate: number;
  daily: DailyCount[];
};

/**
 * 主催者の画面（F-41 参加者の一覧、F-42 CSV、F-43 数字とグラフ。観点表 02 OGS）。
 * どれも主催者だけ。ほかの人には 403、ほかの人の下書きとないイベントは 404（EventsService.findOwn と同じ決まり）。
 * F-40 主催するイベントの一覧は、一覧の形を使い回すため EventsService.listOrganized にある
 */
@Injectable()
export class OrganizerService {
  constructor(
    private readonly events: EventsService,
    private readonly organizer: OrganizerRepository,
  ) {}

  /** F-41 参加者の一覧 */
  async participants(viewerId: bigint, eventId: bigint): Promise<ParticipantsView> {
    await this.events.findOwn(viewerId, eventId);
    const { registered, canceled } = await this.organizer.participants(eventId);
    return { registered: registered.map(toParticipantView), canceled: canceled.map(toParticipantView) };
  }

  /** F-42 CSV。先頭に BOM、日時は日本時間 */
  async csv(viewerId: bigint, eventId: bigint): Promise<string> {
    await this.events.findOwn(viewerId, eventId);
    const { registered, canceled } = await this.organizer.participants(eventId);
    const flat = (row: ParticipantRow) => ({
      displayName: row.user.displayName,
      registeredAt: row.registeredAt,
      canceledAt: row.canceledAt,
    });
    return participantsCsv(registered.map(flat), canceled.map(flat));
  }

  /**
   * F-43 数字とグラフ（機能定義書 05 4.4）。
   * 日ごとの数は、公開した日（下書きは作った日）から、今日か開始の日の早いほうまで
   */
  async stats(viewerId: bigint, eventId: bigint): Promise<StatsView> {
    const event = await this.events.findOwn(viewerId, eventId);
    const [canceledCount, counts] = await Promise.all([
      this.organizer.canceledCount(eventId),
      this.organizer.dailyCounts(eventId),
    ]);
    const now = new Date();
    const until = now.getTime() < event.startsAt.getTime() ? now : event.startsAt;
    return {
      registeredCount: event.registeredCount,
      canceledCount,
      capacity: event.capacity,
      fillRate: Math.round((event.registeredCount / event.capacity) * 100),
      daily: fillDaily(event.publishedAt ?? event.createdAt, until, counts),
    };
  }
}

function toParticipantView(row: ParticipantRow): ParticipantView {
  return {
    user: { id: String(row.user.id), displayName: row.user.displayName },
    registeredAt: row.registeredAt.toISOString(),
    canceledAt: row.canceledAt?.toISOString() ?? null,
  };
}
