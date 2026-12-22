import { Controller, Get, Header, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { CurrentUserId } from "../auth/public.decorator.js";
import { parseId } from "../common/id.js";
import { EventsService, type OrganizedListView } from "../events/events.service.js";
import { OrganizerService, type ParticipantsView, type StatsView } from "./organizer.service.js";

/** 主催者の画面の窓口（docs/機能定義書/05_主催者の画面.md 7章）。どれもログインが要り、読むだけ */
@Controller()
export class OrganizerController {
  constructor(
    private readonly organizer: OrganizerService,
    private readonly events: EventsService,
  ) {}

  /** F-40 主催するイベント */
  @Get("me/events")
  mine(
    @CurrentUserId() userId: bigint,
    @Query("tab") tab: unknown,
    @Query("cursor") cursor: unknown,
  ): Promise<OrganizedListView> {
    return this.events.listOrganized(userId, tab, cursor);
  }

  /** F-41 参加者の一覧 */
  @Get("events/:id/participants")
  participants(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<ParticipantsView> {
    return this.organizer.participants(userId, parseId(id));
  }

  /**
   * F-42 CSV の書き出し。ファイルとしてダウンロードさせる。
   * 断るとき（403、404）は、ほかの窓口と同じエラーの JSON を返す（見出しを付けるのは、作れたあと）。
   * 名簿なので、ブラウザや途中の中継に残さない
   */
  @Get("events/:id/participants.csv")
  @Header("Cache-Control", "no-store")
  async csv(
    @CurrentUserId() userId: bigint,
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const eventId = parseId(id);
    const body = await this.organizer.csv(userId, eventId);
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="participants-${eventId}.csv"`);
    return body;
  }

  /** F-43 数字とグラフ */
  @Get("events/:id/stats")
  stats(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<StatsView> {
    return this.organizer.stats(userId, parseId(id));
  }
}
