import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { LimitPerUser, UserThrottleGuard } from "../auth/user-throttle.guard.js";
import { parseId } from "../common/id.js";
import { AnnouncementsService, type AnnouncementView } from "./announcements.service.js";

/** F-81 主催者からのお知らせの窓口（docs/機能定義書/08_やり取り.md 7章） */
@Controller("events/:id/announcements")
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<{ items: AnnouncementView[] }> {
    return this.announcements.list(userId, parseId(id));
  }

  /** 1時間に5回まで（Resend の無料枠 1日100通を守るため） */
  @Post()
  @UseGuards(UserThrottleGuard)
  @LimitPerUser(5, "hour")
  send(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<AnnouncementView> {
    return this.announcements.send(userId, parseId(id), body);
  }
}
