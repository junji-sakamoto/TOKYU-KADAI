import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { parseId } from "../common/id.js";
import { type CategoryView, type EventListView, type EventView, EventsService } from "./events.service.js";

/**
 * イベント、カテゴリ、タグの窓口（docs/機能定義書/02_イベント.md 7章）と、
 * ほかの人が主催するイベントの一覧（docs/機能定義書/01_新規登録とログイン.md 7章 F-05）。
 * どれもログインが要る。データを変える窓口は、送り元（Origin）も確かめる（origin.guard.ts）
 */
@Controller()
export class EventsController {
  constructor(private readonly events: EventsService) {}

  /** F-16 カテゴリ */
  @Get("categories")
  categories(): Promise<CategoryView[]> {
    return this.events.categories();
  }

  /** F-17 タグの候補 */
  @Get("tags")
  tags(@Query("prefix") prefix: unknown): Promise<string[]> {
    return this.events.suggestTags(prefix);
  }

  /** F-11 一覧と、F-20〜F-23 探す（キーワード、絞り込み、並べ替え、過去。機能定義書 03 7章） */
  @Get("events")
  list(@CurrentUserId() userId: bigint, @Query() query: Record<string, unknown>): Promise<EventListView> {
    return this.events.list(userId, query);
  }

  /** F-10 作る */
  @Post("events")
  create(@CurrentUserId() userId: bigint, @Body() body: unknown): Promise<EventView> {
    return this.events.create(userId, body);
  }

  /** F-12 詳細 */
  @Get("events/:id")
  get(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<EventView> {
    return this.events.get(userId, parseId(id));
  }

  /** F-13 直す */
  @Patch("events/:id")
  update(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<EventView> {
    return this.events.update(userId, parseId(id), body);
  }

  /** F-18 下書きを公開する */
  @Post("events/:id/publish")
  @HttpCode(200)
  publish(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<EventView> {
    return this.events.publish(userId, parseId(id));
  }

  /** F-14 中止する */
  @Post("events/:id/cancel")
  @HttpCode(200)
  cancel(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<EventView> {
    return this.events.cancel(userId, parseId(id));
  }

  /** F-15 消す */
  @Delete("events/:id")
  @HttpCode(204)
  remove(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<void> {
    return this.events.remove(userId, parseId(id));
  }

  /** F-05 ほかの人が主催する、これから開催のイベント */
  @Get("users/:id/events")
  byOrganizer(
    @CurrentUserId() userId: bigint,
    @Param("id") id: string,
    @Query("cursor") cursor: unknown,
  ): Promise<EventListView> {
    return this.events.listByOrganizer(userId, parseId(id), cursor);
  }
}
