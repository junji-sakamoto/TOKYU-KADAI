// サーバーとやり取りするデータの形(機能定義書 01〜08 の 7章)。
// 段階0以降、サーバーの型と合わせる。片方を変えたら、もう片方も変える

export type Id = string;

/** isOperator は運営者か(機能定義書 08 2章)。画面の出し方だけに使い、決めるのはサーバー */
export type Me = { id: Id; displayName: string; bio: string | null; email: string; isOperator: boolean };
export type UserSummary = { id: Id; displayName: string };
export type UserProfile = UserSummary & { bio: string | null };

export type Category = { id: number; slug: string; name: string };

export type EventStatus = "DRAFT" | "PUBLISHED" | "CANCELED";
export type EventFormat = "VENUE" | "ONLINE";

/** 受付の状態(機能一覧 3.4) */
export type Availability =
  | "CANCELED"
  | "ENDED"
  | "ONGOING"
  | "CLOSED"
  | "FULL"
  | "FEW_LEFT"
  | "OPEN";

export type EventItem = {
  id: Id;
  title: string;
  description: string;
  category: Category;
  tags: string[];
  organizer: UserSummary;
  status: EventStatus;
  availability: Availability;
  startsAt: string;
  endsAt: string;
  deadlineAt: string;
  format: EventFormat;
  venue: string | null;
  onlineUrl: string | null;
  capacity: number;
  registeredCount: number;
  remainingSeats: number;
  isOrganizer: boolean;
  isRegistered: boolean;
  createdAt: string;
  /** 質問の数(機能定義書 08 7章) */
  questionCount: number;
  /** お知らせを送れるか(主催者で、公開中で、終わる前) */
  canAnnounce: boolean;
  /** アンケート：送れる、送った、どちらでもない */
  feedback: "CAN_SEND" | "SENT" | null;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export type EventSort = "start" | "new" | "popular";

/** 探す条件(機能定義書 03 7章)。URL の ?q=… と同じ名前 */
export type EventQuery = {
  q?: string;
  category?: string;
  tag?: string[];
  from?: string;
  to?: string;
  format?: EventFormat;
  available?: boolean;
  sort?: EventSort;
  past?: boolean;
};

export type EventInput = {
  title: string;
  description: string;
  categoryId: number;
  tags: string[];
  startsAt: string;
  endsAt: string;
  deadlineAt: string | null;
  format: EventFormat;
  venue: string | null;
  onlineUrl: string | null;
  capacity: number;
};

export type MyEventsTab = "draft" | "published" | "canceled" | "ended";

export type Participant = {
  user: UserSummary;
  registeredAt: string;
  canceledAt: string | null;
};

export type EventStats = {
  registeredCount: number;
  canceledCount: number;
  capacity: number;
  fillRate: number;
  daily: { date: string; count: number }[];
};

export type NotificationType =
  | "REGISTRATION_CONFIRMED"
  | "NEW_REGISTRATION"
  | "REGISTRATION_CANCELED"
  | "EVENT_CANCELED"
  | "EVENT_UPDATED"
  | "REMINDER"
  | "QUESTION_POSTED"
  | "QUESTION_ANSWERED"
  | "ANNOUNCEMENT"
  | "INQUIRY_REPLIED";

export type NotificationItem = {
  id: Id;
  type: NotificationType;
  /** INQUIRY_REPLIED のときは null で、代わりに inquiry が入る(機能定義書 06 7章) */
  event: { id: Id; title: string } | null;
  inquiry: { id: Id; subject: string } | null;
  actor: UserSummary | null;
  read: boolean;
  createdAt: string;
};

export type CalendarItem = {
  id: Id;
  title: string;
  startsAt: string;
  endsAt: string;
  status: EventStatus;
  role: "ORGANIZER" | "REGISTERED" | "NONE";
};

// ---- やり取り(機能定義書 08) ----

export type Question = {
  id: Id;
  body: string;
  author: UserSummary;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  canDelete: boolean;
};

export type Announcement = {
  id: Id;
  title: string;
  body: string;
  recipientCount: number;
  createdAt: string;
};

export type InquiryCategory = "BUG" | "REQUEST" | "OTHER";
export type InquiryStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

export type InquiryReply = { id: Id; fromOperator: boolean; author: UserSummary | null; body: string; createdAt: string };

export type Inquiry = {
  id: Id;
  category: InquiryCategory;
  subject: string;
  body: string;
  status: InquiryStatus;
  author: UserSummary;
  hasNewReply: boolean;
  createdAt: string;
  lastReplyAt: string | null;
};

export type InquiryDetail = Inquiry & { replies: InquiryReply[] };

/** 誰が書いたかは入れない(機能定義書 08 4.4) */
export type FeedbackComment = { id: Id; rating: number; comment: string | null; createdAt: string };

export type FeedbackSummary = {
  count: number;
  average: number | null;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  items: FeedbackComment[];
};

/** エラーの code(機能定義書 01 7.1) */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "BAD_REQUEST"
  | "INVITE_CODE_INVALID"
  | "LOGIN_FAILED"
  | "AUTH_REQUIRED"
  | "TOKEN_EXPIRED"
  | "ORIGIN_NOT_ALLOWED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "EVENT_FULL"
  | "DEADLINE_PASSED"
  | "ALREADY_REGISTERED"
  | "NOT_REGISTERED"
  | "OWN_EVENT"
  | "EVENT_NOT_OPEN"
  | "HAS_REGISTRATIONS"
  | "CAPACITY_TOO_SMALL"
  | "QUESTION_ALREADY_ANSWERED"
  | "NO_RECIPIENTS"
  | "INQUIRY_CLOSED"
  | "FEEDBACK_NOT_OPEN"
  | "FEEDBACK_ALREADY_SENT"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  // ここから下は、サーバーは返さない、画面の中だけの code(機能定義書 01 7.1 の表の下)
  | "NETWORK_ERROR"
  | "NOT_IMPLEMENTED";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: Record<string, string[]>;
  /** 500・503 のときにサーバーが付けるエラー番号。問い合わせのときに、ログと突き合わせる */
  readonly errorId?: string;

  constructor(status: number, code: ErrorCode, message: string, fields?: Record<string, string[]>, errorId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.errorId = errorId;
  }
}

/** 画面に出す文言(機能定義書 04 5章など)。サーバーの message より、こちらを優先する */
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  EVENT_FULL: "満席になったため申し込めませんでした",
  ALREADY_REGISTERED: "すでに申し込んでいます",
  NOT_REGISTERED: "このイベントには申し込んでいません",
  OWN_EVENT: "自分が主催するイベントには申し込めません",
  EVENT_NOT_OPEN: "このイベントは申し込みを受け付けていません",
  NOT_FOUND: "見つかりません",
  HAS_REGISTRATIONS: "申し込みがあるので削除できません。中止にしてください",
  TOO_MANY_REQUESTS:
    "試した回数が多すぎます。しばらくしてからもう一度お試しください",
  TOKEN_EXPIRED: "ログインの期限が切れました。もう一度ログインしてください",
  QUESTION_ALREADY_ANSWERED: "答えがついた質問は消せません",
  NO_RECIPIENTS: "申し込み中の人がいないため、送れません",
  INQUIRY_CLOSED: "この問い合わせは完了しています。続きは新しい問い合わせで送ってください",
  FEEDBACK_NOT_OPEN: "アンケートは、イベントが終わってから30日のあいだだけ送れます",
  FEEDBACK_ALREADY_SENT: "このイベントのアンケートは送信済みです",
  NETWORK_ERROR: "サーバーにつながりませんでした。時間をおいてもう一度お試しください",
  NOT_IMPLEMENTED: "この機能はまだ作っていません",
};

/**
 * 画面に出すエラーの文言。
 * useServerMessage を付けると、サーバーの文言をそのまま使う。同じ code でも場面で文言が違うもの
 * (EVENT_NOT_OPEN は、申し込みでは「受け付けていません」、イベントを直すときは「直せません」)に使う
 */
export function errorMessage(error: unknown, options: { useServerMessage?: boolean } = {}): string {
  if (error instanceof ApiError) {
    const message = (options.useServerMessage ? undefined : MESSAGES[error.code]) ?? error.message;
    return error.errorId ? `${message}（エラー番号：${error.errorId}）` : message;
  }
  return "サーバーにつながりません。時間をおいて、もう一度お試しください";
}
