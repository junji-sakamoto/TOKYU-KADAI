import { Controller, Delete, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { parseId } from "../common/id.js";
import { type EventListView, EventsService } from "../events/events.service.js";
import { type CancelView, type RegisterView, RegistrationsService } from "./registrations.service.js";

/**
 * 申し込みの窓口（docs/機能定義書/04_申し込み.md 7章）。どれもログインが要る。
 * 申し込みは1人1イベントに1つなので、パスは registration（単数）にする。
 * データを変える窓口は、送り元（Origin）も確かめる（origin.guard.ts）
 */
@Controller()
export class RegistrationsController {
  constructor(
    private readonly registrations: RegistrationsService,
    private readonly events: EventsService,
  ) {}

  /** F-30 申し込む */
  @Post("events/:id/registration")
  register(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<RegisterView> {
    return this.registrations.register(userId, parseId(id));
  }

  /** F-31 キャンセルする */
  @Delete("events/:id/registration")
  @HttpCode(200)
  cancel(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<CancelView> {
    return this.registrations.cancel(userId, parseId(id));
  }

  /** F-34 自分の参加予定 */
  @Get("me/registrations")
  mine(
    @CurrentUserId() userId: bigint,
    @Query("tab") tab: unknown,
    @Query("cursor") cursor: unknown,
  ): Promise<EventListView> {
    return this.events.listRegistered(userId, tab, cursor);
  }
}
