import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { LimitPerUser, UserThrottleGuard } from "../auth/user-throttle.guard.js";
import { parseId } from "../common/id.js";
import { QuestionsService, type QuestionView } from "./questions.service.js";

/** F-80 イベントへの質問の窓口（docs/機能定義書/08_やり取り.md 7章） */
@Controller()
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get("events/:id/questions")
  list(
    @CurrentUserId() userId: bigint,
    @Param("id") id: string,
    @Query("cursor") cursor: unknown,
  ): Promise<{ items: QuestionView[]; nextCursor: string | null }> {
    return this.questions.list(userId, parseId(id), cursor);
  }

  @Post("events/:id/questions")
  @UseGuards(UserThrottleGuard)
  @LimitPerUser(5, "minute")
  ask(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<QuestionView> {
    return this.questions.ask(userId, parseId(id), body);
  }

  @Put("questions/:id/answer")
  answer(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<QuestionView> {
    return this.questions.answer(userId, parseId(id), body);
  }

  @Delete("questions/:id")
  @HttpCode(204)
  remove(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<void> {
    return this.questions.remove(userId, parseId(id));
  }
}
