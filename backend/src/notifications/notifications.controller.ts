import { Body, Controller, Get, Headers, HttpCode, Post, Query } from "@nestjs/common";
import { CurrentUserId, Public, SkipOriginCheck } from "../auth/public.decorator.js";
import { type NotificationListView, NotificationsService } from "./notifications.service.js";

/** 通知の窓口（docs/機能定義書/06_通知.md 7章）。どれもログインが要る */
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** F-55 通知の一覧 */
  @Get()
  list(@CurrentUserId() userId: bigint, @Query("cursor") cursor: unknown): Promise<NotificationListView> {
    return this.notifications.list(userId, cursor);
  }

  /** F-51 未読の数 */
  @Get("unread-count")
  unreadCount(@CurrentUserId() userId: bigint): Promise<{ unreadCount: number }> {
    return this.notifications.unreadCount(userId);
  }

  /** F-51 既読にする */
  @Post("read")
  @HttpCode(200)
  markRead(@CurrentUserId() userId: bigint, @Body() body: unknown): Promise<{ unreadCount: number }> {
    return this.notifications.markRead(userId, body);
  }
}

/**
 * リマインダーの窓口（F-54。機能定義書 06 4.5）。GitHub Actions が合言葉を付けて呼ぶ。
 * ログインの Cookie は使わないので @Public() にし、合言葉で守る。curl は Origin を付けないので、送り元の確認もしない。
 * 回数の制限（ThrottlerGuard）は付けない
 */
@Controller("internal")
export class RemindersController {
  constructor(private readonly notifications: NotificationsService) {}

  @Public()
  @SkipOriginCheck()
  @Post("reminders")
  @HttpCode(200)
  send(@Headers("authorization") authorization: unknown): Promise<{ sent: number }> {
    return this.notifications.sendReminders(authorization);
  }
}
