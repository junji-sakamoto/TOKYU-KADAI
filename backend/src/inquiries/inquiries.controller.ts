import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUserId } from "../auth/public.decorator.js";
import { LimitPerUser, UserThrottleGuard } from "../auth/user-throttle.guard.js";
import { parseId } from "../common/id.js";
import {
  InquiriesService,
  type InquiryDetailView,
  type InquiryListView,
  type InquiryView,
  type ReplyView,
} from "./inquiries.service.js";

/** F-82 運営への問い合わせの窓口（docs/機能定義書/08_やり取り.md 7章）。operator/ は運営者だけ */
@Controller()
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Get("me/inquiries")
  mine(@CurrentUserId() userId: bigint, @Query("cursor") cursor: unknown): Promise<InquiryListView> {
    return this.inquiries.mine(userId, cursor);
  }

  @Post("inquiries")
  @UseGuards(UserThrottleGuard)
  @LimitPerUser(5, "hour")
  create(@CurrentUserId() userId: bigint, @Body() body: unknown): Promise<InquiryView> {
    return this.inquiries.create(userId, body);
  }

  @Get("inquiries/:id")
  get(@CurrentUserId() userId: bigint, @Param("id") id: string): Promise<InquiryDetailView> {
    return this.inquiries.get(userId, parseId(id));
  }

  @Post("inquiries/:id/replies")
  @UseGuards(UserThrottleGuard)
  @LimitPerUser(5, "minute")
  reply(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<ReplyView> {
    return this.inquiries.reply(userId, parseId(id), body);
  }

  @Get("operator/inquiries")
  operatorList(@CurrentUserId() userId: bigint, @Query("status") status: unknown, @Query("cursor") cursor: unknown) {
    return this.inquiries.operatorList(userId, status, cursor);
  }

  @Patch("operator/inquiries/:id")
  setStatus(@CurrentUserId() userId: bigint, @Param("id") id: string, @Body() body: unknown): Promise<InquiryView> {
    return this.inquiries.setStatus(userId, parseId(id), body);
  }
}
