// サーバーとやり取りするデータの形(機能定義書 01〜07 の 7章)。
// 段階0以降、サーバーの型と合わせる。片方を変えたら、もう片方も変える

export type Id = string;

export type Me = { id: Id; displayName: string; bio: string | null; email: string };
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
  | "REMINDER";

export type NotificationItem = {
  id: Id;
  type: NotificationType;
  event: { id: Id; title: string };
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

/** エラーの code(機能定義書 01 7.1) */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "BAD_REQUEST"
  | "INVITE_CODE_INVALID"
  | "LOGIN_FAILED"
  | "AUTH_REQUIRED"
  | "TOKEN_EXPIRED"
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
  | "TOO_MANY_REQUESTS"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields?: Record<string, string[]>;

  constructor(status: number, code: ErrorCode, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** 画面に出す文言(機能定義書 04 5章など)。サーバーの message より、こちらを優先する */
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  EVENT_FULL: "満席になったため申し込めませんでした",
  ALREADY_REGISTERED: "すでに申し込んでいます",
  NOT_REGISTERED: "このイベントには申し込んでいません",
  OWN_EVENT: "自分が主催するイベントには申し込めません",
  EVENT_NOT_OPEN: "このイベントは申し込みを受け付けていません",
  FORBIDDEN: "この操作は主催者だけができます",
  NOT_FOUND: "見つかりません",
  HAS_REGISTRATIONS: "申し込みがあるので削除できません。中止にしてください",
  TOO_MANY_REQUESTS:
    "試した回数が多すぎます。しばらくしてからもう一度お試しください",
  TOKEN_EXPIRED: "ログインの期限が切れました。もう一度ログインしてください",
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return MESSAGES[error.code] ?? error.message;
  return "サーバーにつながりません。時間をおいて、もう一度お試しください";
}
