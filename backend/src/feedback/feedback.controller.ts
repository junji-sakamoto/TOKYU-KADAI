import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { LimitPerUser, UserThrottleGuard } from "../auth/user-throttle.guard.js";
import { parseId } from "../common/id.js";
import { FeedbackService, type FeedbackSummaryView } from "./feedback.service.js";

/** F-83 参加後のアンケートの窓口（docs/機能定義書/08_やり取り.md 7章） */
@Controller()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post("events/:id/feedback")
  @UseGuards(UserThrottleGuard)
  @LimitPerUser(5, "minute")
  send(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<void> {
    return this.feedback.send(userId, parseId(id), body);
  }

  @Get("me/events/:id/feedback")
  summary(
    @CurrentUserId() userId: bigint,
    @Param("id") id: string,
    @Query("cursor") cursor: unknown,
  ): Promise<FeedbackSummaryView> {
    return this.feedback.summary(userId, parseId(id), cursor);
  }
}
