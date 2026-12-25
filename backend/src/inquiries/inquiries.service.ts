import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { parseBody } from "../common/validate.js";
import { readCursor, splitPage } from "../events/cursor.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { UsersService } from "../users/users.service.js";
import { InquiriesRepository, type InquiryRow, type LastReplies, type ReplyRow } from "./inquiries.repository.js";
import { INQUIRY_STATUSES, inquirySchema, replySchema, statusSchema } from "./inquiries.schemas.js";

type Status = (typeof INQUIRY_STATUSES)[number];

/** 返す問い合わせの形（docs/機能定義書/08_やり取り.md 7章）。メールアドレスは返さない */
export type InquiryView = {
  id: string;
  category: "BUG" | "REQUEST" | "OTHER";
  subject: string;
  body: string;
  status: Status;
  author: { id: string; displayName: string };
  /** 本人が最後に開いたあとに、運営者の返信があるか */
  hasNewReply: boolean;
  createdAt: string;
  lastReplyAt: string | null;
};

/** 運営者の返信では author を null にする（運営者の ID と表示名は返さない） */
export type ReplyView = {
  id: string;
  fromOperator: boolean;
  author: { id: string; displayName: string } | null;
  body: string;
  createdAt: string;
};

export type InquiryDetailView = InquiryView & { replies: ReplyView[] };
export type InquiryListView = { items: InquiryView[]; nextCursor: string | null };

const NOT_FOUND = () => new ApiError(404, "NOT_FOUND", "見つかりません");

/** F-82 運営への問い合わせ（docs/機能定義書/08_やり取り.md 4.3） */
@Injectable()
export class InquiriesService {
  constructor(
    private readonly inquiries: InquiriesRepository,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 自分の問い合わせ。新しい順 */
  async mine(userId: bigint, cursor: unknown): Promise<InquiryListView> {
    const page = splitPage(await this.inquiries.listByUser(userId, readCursor(cursor, "new")), "new");
    return { items: await this.toViews(page.rows), nextCursor: page.nextCursor };
  }

  async create(userId: bigint, body: unknown): Promise<InquiryView> {
    const row = await this.inquiries.create(userId, parseBody(inquirySchema, body), new Date());
    return toView(row, { any: null, operator: null });
  }

  /** 詳細。本人と運営者だけ。本人が開いたら「新しい返信」の札を消す */
  async get(viewerId: bigint, id: bigint): Promise<InquiryDetailView> {
    const { row } = await this.findVisible(viewerId, id);
    // 読む前の時刻で「読んだ」と記録する。読んでいるあいだに届いた返信は、新しい返信のまま残る
    if (row.userId === viewerId) {
      const now = new Date();
      await this.inquiries.markRead(id, now);
      row.authorReadAt = now;
    }
    const replies = await this.inquiries.replies(id);
    const operatorReplies = replies.filter((r) => r.fromOperator);
    const last = { any: replies.at(-1)?.createdAt ?? null, operator: operatorReplies.at(-1)?.createdAt ?? null };
    return { ...toView(row, last), replies: replies.map(toReplyView) };
  }

  /** 返信する。本人の返信は、その人が運営者でも本人として扱う */
  async reply(viewerId: bigint, id: bigint, body: unknown): Promise<ReplyView> {
    const { fromOperator } = await this.findVisible(viewerId, id);
    const input = parseBody(replySchema, body);
    const result = await this.inquiries.reply(id, viewerId, fromOperator, input.body);
    if (result.kind !== "ok") {
      if (result.kind === "gone") throw NOT_FOUND();
      throw new ApiError(409, "INQUIRY_CLOSED", "この問い合わせは完了しています。続きは新しい問い合わせで送ってください");
    }
    void this.notifications.deliver(result.notifications);
    return toReplyView(result.reply);
  }

  /** 運営者の一覧。状態で分けて、待たせている順。3つの状態の件数も返す */
  async operatorList(
    viewerId: bigint,
    status: unknown,
    cursor: unknown,
  ): Promise<InquiryListView & { counts: Record<Status, number> }> {
    await this.requireOperator(viewerId);
    const which = status === undefined ? "OPEN" : INQUIRY_STATUSES.find((s) => s === status);
    if (!which) throw new ApiError(400, "BAD_REQUEST", "問い合わせの状態が正しくありません");
    const [rows, counts] = await Promise.all([
      this.inquiries.listByStatus(which, readCursor(cursor, "oldest")),
      this.inquiries.counts(),
    ]);
    const page = splitPage(rows, "oldest");
    return { items: await this.toViews(page.rows), nextCursor: page.nextCursor, counts };
  }

  /** 状態を変える。運営者だけ。完了から戻すこともできる */
  async setStatus(viewerId: bigint, id: bigint, body: unknown): Promise<InquiryView> {
    await this.requireOperator(viewerId);
    const { status } = parseBody(statusSchema, body);
    if (!(await this.inquiries.setStatus(id, status))) throw NOT_FOUND();
    const row = await this.inquiries.findById(id);
    if (!row) throw NOT_FOUND();
    return (await this.toViews([row]))[0];
  }

  private async requireOperator(userId: bigint): Promise<void> {
    if (!(await this.users.isOperator(userId))) throw new ApiError(403, "FORBIDDEN", "この操作は運営者だけができます");
  }

  /** 見てよい問い合わせ。本人でも運営者でもなければ、あることを知らせないため 404（CM-10） */
  private async findVisible(viewerId: bigint, id: bigint): Promise<{ row: InquiryRow; fromOperator: boolean }> {
    const row = await this.inquiries.findById(id);
    if (!row) throw NOT_FOUND();
    if (row.userId === viewerId) return { row, fromOperator: false };
    if (!(await this.users.isOperator(viewerId))) throw NOT_FOUND();
    return { row, fromOperator: true };
  }

  private async toViews(rows: InquiryRow[]): Promise<InquiryView[]> {
    const last = await this.inquiries.lastReplies(rows.map((row) => row.id));
    return rows.map((row) => toView(row, last.get(row.id) ?? { any: null, operator: null }));
  }
}

function toView(row: InquiryRow, last: LastReplies): InquiryView {
  return {
    id: String(row.id),
    category: row.category,
    subject: row.subject,
    body: row.body,
    status: row.status,
    author: { id: String(row.user.id), displayName: row.user.displayName },
    hasNewReply: last.operator !== null && last.operator.getTime() > row.authorReadAt.getTime(),
    createdAt: row.createdAt.toISOString(),
    lastReplyAt: last.any?.toISOString() ?? null,
  };
}

function toReplyView(row: ReplyRow): ReplyView {
  return {
    id: String(row.id),
    fromOperator: row.fromOperator,
    author: row.fromOperator ? null : { id: String(row.user.id), displayName: row.user.displayName },
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}
