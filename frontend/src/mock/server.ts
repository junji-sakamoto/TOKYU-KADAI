// 試作のサーバーの代わり。機能定義書 01〜08 の決まり(判定の順番、エラーの code、返す形)で動く。
// データはブラウザのメモリだけに持つので、再読み込みすると最初に戻る
import {
  ApiError,
  type Announcement,
  type FeedbackSummary,
  type Inquiry,
  type InquiryCategory,
  type InquiryDetail,
  type InquiryStatus,
  type Question,
  type CalendarItem,
  type EventInput,
  type EventItem,
  type EventQuery,
  type EventStats,
  type Me,
  type MyEventsTab,
  type NotificationItem,
  type NotificationType,
  type Page,
  type Participant,
  type UserProfile,
} from "../api/types";
import { computeAvailability } from "../lib/availability";
import { jstDateKey, jstDateRangeToUtc, toIsoUtc, toJst } from "../lib/datetime";
import { addDays } from "date-fns";
import { normalizeTag } from "../schemas/event";
import { createSeed, DEMO_INVITE_CODE, DEMO_OPERATOR_EMAILS, type Db, type EventRow, type InquiryRow, type RegistrationRow } from "./seed";

const PAGE = 20;
let db: Db = createSeed();

// ---- ログインしている人(デモでは、ブラウザのタブごとに覚える) ----

const SESSION_KEY = "demo-user-id";
function currentUserId(): string | null {
  return sessionStorage.getItem(SESSION_KEY);
}
function requireUser(): string {
  const id = currentUserId();
  if (!id) throw new ApiError(401, "AUTH_REQUIRED", "ログインしてください");
  return id;
}

// ---- リアルタイムの通知(本番では Socket.IO。機能定義書 06 4.1) ----

type Listener = (n: NotificationItem, unreadCount: number) => void;
const listeners = new Set<Listener>();
export function subscribeNotifications(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(userId: string, eventId: string, type: NotificationType, actorId: string | null = null) {
  const ev = db.events.find((e) => e.id === eventId)!;
  push({ userId, eventId, inquiryId: null, type, actorId, eventTitle: ev.title });
}

/** 問い合わせへの返信の通知(機能定義書 06 7章。event は null) */
function notifyInquiry(userId: string, inquiryId: string) {
  push({ userId, eventId: null, inquiryId, type: "INQUIRY_REPLIED", actorId: null, eventTitle: null });
}

function push(v: Omit<Db["notifications"][number], "id" | "readAt" | "createdAt">) {
  const row = { ...v, id: String(db.seq++), readAt: null, createdAt: new Date().toISOString() };
  db.notifications.push(row);
  // COMMIT のあとで、受け取る人が画面を開いていれば送る
  if (v.userId === currentUserId()) {
    const item = toNotification(row);
    const count = unreadCount();
    queueMicrotask(() => listeners.forEach((l) => l(item, count)));
  }
}

// ---- 形を変える ----

const page = <T>(all: T[], cursor?: string | null): Page<T> => {
  const start = cursor ? Number(cursor) : 0;
  const items = all.slice(start, start + PAGE);
  return { items, nextCursor: start + PAGE < all.length ? String(start + PAGE) : null };
};

const user = (id: string) => {
  const u = db.users.find((x) => x.id === id)!;
  return { id: u.id, displayName: u.displayName };
};

function isRegistered(eventId: string, userId: string | null) {
  return db.registrations.some(
    (r) => r.eventId === eventId && r.userId === userId && r.status === "REGISTERED",
  );
}

function toEvent(e: EventRow, viewerId: string | null, full = true): EventItem {
  const isOrganizer = e.organizerId === viewerId;
  const registered = isRegistered(e.id, viewerId);
  return {
    id: e.id,
    title: e.title,
    description: full ? e.description : e.description.slice(0, 200),
    category: db.categories.find((c) => c.id === e.categoryId)!,
    tags: e.tags,
    organizer: user(e.organizerId),
    status: e.status,
    availability: computeAvailability(e, new Date()),
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    deadlineAt: e.deadlineAt,
    format: e.format,
    venue: e.venue,
    // 参加用の URL は、申し込み中の人と主催者にだけ返す(機能定義書 02 4.3)
    onlineUrl: isOrganizer || registered ? e.onlineUrl : null,
    capacity: e.capacity,
    registeredCount: e.registeredCount,
    remainingSeats: e.capacity - e.registeredCount,
    isOrganizer,
    isRegistered: registered,
    createdAt: e.createdAt,
    questionCount: db.questions.filter((q) => q.eventId === e.id).length,
    canAnnounce: isOrganizer && e.status === "PUBLISHED" && !ended(e),
    feedback: feedbackState(e, viewerId),
  };
}

/** アンケートを送れるか(機能定義書 08 4.4) */
const FEEDBACK_DAYS = 30;
function feedbackOpen(e: EventRow) {
  return e.status === "PUBLISHED" && ended(e) && now() < Date.parse(e.endsAt) + FEEDBACK_DAYS * 86_400_000;
}
function feedbackState(e: EventRow, viewerId: string | null): EventItem["feedback"] {
  if (!viewerId || e.organizerId === viewerId || !isRegistered(e.id, viewerId)) return null;
  if (db.feedbacks.some((f) => f.eventId === e.id && f.userId === viewerId)) return "SENT";
  return feedbackOpen(e) ? "CAN_SEND" : null;
}

function toNotification(n: Db["notifications"][number]): NotificationItem {
  return {
    id: n.id,
    type: n.type,
    event: n.eventId ? { id: n.eventId, title: n.eventTitle ?? "" } : null,
    inquiry: n.inquiryId ? { id: n.inquiryId, subject: db.inquiries.find((i) => i.id === n.inquiryId)?.subject ?? "" } : null,
    actor: n.actorId ? user(n.actorId) : null,
    read: n.readAt !== null,
    createdAt: n.createdAt,
  };
}

/** 見てよいイベント。ほかの人の下書きは「見つかりません」(機能一覧 3.1) */
function findVisible(id: string, viewerId: string): EventRow {
  const e = db.events.find((x) => x.id === id);
  if (!e || (e.status === "DRAFT" && e.organizerId !== viewerId))
    throw new ApiError(404, "NOT_FOUND", "見つかりません");
  return e;
}

/** 主催者だけの操作 */
function findOwn(id: string, viewerId: string): EventRow {
  const e = findVisible(id, viewerId);
  if (e.organizerId !== viewerId)
    throw new ApiError(403, "FORBIDDEN", "この操作は主催者だけができます");
  return e;
}

/** 運営者か。大文字・小文字を区別せずに比べる(非機能要件 6章)。頼みのたびに判定する */
function isOperator(userId: string | null): boolean {
  const u = db.users.find((x) => x.id === userId);
  return Boolean(u && DEMO_OPERATOR_EMAILS.some((m) => m.toLowerCase() === u.email.toLowerCase()));
}
function requireOperator(): string {
  const id = requireUser();
  if (!isOperator(id)) throw new ApiError(403, "FORBIDDEN", "この操作は運営者だけができます");
  return id;
}

/** 本人か運営者だけが見られる問い合わせ。ほかの人には「見つかりません」(機能定義書 08 4.3) */
function findInquiry(id: string, viewerId: string): InquiryRow {
  const i = db.inquiries.find((x) => x.id === id);
  if (!i || (i.userId !== viewerId && !isOperator(viewerId))) throw new ApiError(404, "NOT_FOUND", "見つかりません");
  return i;
}

function toInquiry(i: InquiryRow): Inquiry {
  const replies = db.inquiryReplies.filter((r) => r.inquiryId === i.id);
  const last = replies.at(-1)?.createdAt ?? null;
  return {
    id: i.id,
    category: i.category,
    subject: i.subject,
    body: i.body,
    status: i.status,
    author: user(i.userId),
    hasNewReply: replies.some((r) => r.fromOperator && r.createdAt > i.authorReadAt),
    createdAt: i.createdAt,
    lastReplyAt: last,
  };
}

/** 書けるのは、公開中で終わる前のイベントだけ(質問・お知らせ。機能定義書 08 4.1、4.2) */
function requireOpen(e: EventRow) {
  if (e.status !== "PUBLISHED" || ended(e))
    throw new ApiError(409, "EVENT_NOT_OPEN", "このイベントは終わったか中止になったため、送れません");
}

const now = () => Date.now();
const started = (e: EventRow) => Date.parse(e.startsAt) <= now();
const ended = (e: EventRow) => Date.parse(e.endsAt) <= now();

// ---- 01 新規登録とログイン ----

function toMe(id: string): Me {
  const u = db.users.find((x) => x.id === id)!;
  return { id: u.id, displayName: u.displayName, bio: u.bio, email: u.email, isOperator: isOperator(u.id) };
}

export const server = {
  me(): Me {
    return toMe(requireUser());
  },
  login(email: string, password: string): Me {
    const u = db.users.find((x) => x.email === email.trim().toLowerCase());
    if (!u || u.password !== password)
      throw new ApiError(401, "LOGIN_FAILED", "メールアドレスまたはパスワードが違います");
    sessionStorage.setItem(SESSION_KEY, u.id);
    return toMe(u.id);
  },
  signup(v: { inviteCode: string; email: string; displayName: string; password: string }): Me {
    if (v.inviteCode.trim() !== DEMO_INVITE_CODE)
      throw new ApiError(400, "INVITE_CODE_INVALID", "招待コードが違います", {
        inviteCode: ["招待コードが違います"],
      });
    const email = v.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email))
      throw new ApiError(409, "DUPLICATE", "このメールアドレスはすでに登録されています", {
        email: ["このメールアドレスはすでに登録されています"],
      });
    const id = String(db.seq++);
    db.users.push({ id, email, password: v.password, displayName: v.displayName.trim(), bio: null });
    sessionStorage.setItem(SESSION_KEY, id);
    return toMe(id);
  },
  logout() {
    sessionStorage.removeItem(SESSION_KEY);
  },
  updateProfile(v: { displayName: string; bio: string }): Me {
    const id = requireUser();
    const u = db.users.find((x) => x.id === id)!;
    u.displayName = v.displayName.trim();
    u.bio = v.bio.trim() || null;
    return toMe(id);
  },
  getUser(id: string): UserProfile {
    requireUser();
    const u = db.users.find((x) => x.id === id);
    if (!u) throw new ApiError(404, "NOT_FOUND", "見つかりません");
    return { id: u.id, displayName: u.displayName, bio: u.bio };
  },
  userEvents(id: string, cursor?: string | null): Page<EventItem> {
    const viewer = requireUser();
    const list = db.events
      .filter((e) => e.organizerId === id && e.status === "PUBLISHED" && !ended(e))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return page(list.map((e) => toEvent(e, viewer, false)), cursor);
  },

  // ---- 02 イベント、03 探す ----

  categories() {
    return db.categories;
  },
  tags(prefix: string): string[] {
    const p = normalizeTag(prefix);
    const counts = new Map<string, number>();
    for (const e of db.events)
      if (e.status === "PUBLISHED")
        for (const t of e.tags) if (t.startsWith(p)) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t]) => t);
  },
  listEvents(q: EventQuery, cursor?: string | null): Page<EventItem> {
    const viewer = requireUser();
    const words = (q.q ?? "").split(/[\s　]+/).filter(Boolean).slice(0, 5).map((w) => w.toLowerCase());
    const range = jstDateRangeToUtc(q.from, q.to);
    const tags = (q.tag ?? []).map(normalizeTag);
    let list = db.events.filter((e) => {
      if (e.status !== "PUBLISHED") return false;
      if (q.past ? !ended(e) : ended(e)) return false;
      const text = `${e.title}\n${e.description}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
      if (q.category && db.categories.find((c) => c.id === e.categoryId)?.slug !== q.category) return false;
      if (!tags.every((t) => e.tags.includes(t))) return false;
      if (range.gte && e.startsAt < range.gte) return false;
      if (range.lt && e.startsAt >= range.lt) return false;
      if (q.format && e.format !== q.format) return false;
      if (q.available && !q.past && (e.registeredCount >= e.capacity || Date.parse(e.deadlineAt) <= now())) return false;
      return true;
    });
    if (q.past) list.sort((a, b) => b.startsAt.localeCompare(a.startsAt) || Number(b.id) - Number(a.id));
    else if (q.sort === "new") list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id));
    else if (q.sort === "popular") list.sort((a, b) => b.registeredCount - a.registeredCount || Number(b.id) - Number(a.id));
    else list.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || Number(a.id) - Number(b.id));
    list = list.slice();
    return page(list.map((e) => toEvent(e, viewer, false)), cursor);
  },
  getEvent(id: string): EventItem {
    const viewer = requireUser();
    return toEvent(findVisible(id, viewer), viewer);
  },
  createEvent(input: EventInput, publish: boolean): EventItem {
    const viewer = requireUser();
    if (Date.parse(input.startsAt) <= now())
      throw new ApiError(400, "VALIDATION_FAILED", "入力に問題があります", {
        startsAt: ["開始の日時は、今より後にしてください"],
      });
    const created = new Date().toISOString();
    const row: EventRow = {
      id: String(db.seq++),
      organizerId: viewer,
      ...input,
      tags: [...new Set(input.tags.map(normalizeTag))],
      deadlineAt: input.deadlineAt ?? input.startsAt,
      status: publish ? "PUBLISHED" : "DRAFT",
      registeredCount: 0,
      publishedAt: publish ? created : null,
      createdAt: created,
    };
    db.events.push(row);
    return toEvent(row, viewer);
  },
  updateEvent(id: string, input: EventInput): EventItem {
    const viewer = requireUser();
    const e = findOwn(id, viewer);
    if (e.status === "CANCELED" || started(e))
      throw new ApiError(409, "EVENT_NOT_OPEN", "開始したイベント、中止したイベントは直せません");
    if (input.capacity < e.registeredCount)
      throw new ApiError(409, "CAPACITY_TOO_SMALL", `定員は、今の参加者数（${e.registeredCount}人）より少なくできません`, {
        capacity: [`定員は、今の参加者数（${e.registeredCount}人）より少なくできません`],
      });
    const changed =
      e.startsAt !== input.startsAt || e.endsAt !== input.endsAt || e.format !== input.format ||
      e.venue !== input.venue || e.onlineUrl !== input.onlineUrl;
    Object.assign(e, input, {
      tags: [...new Set(input.tags.map(normalizeTag))],
      deadlineAt: input.deadlineAt ?? input.startsAt,
    });
    if (e.status === "PUBLISHED" && changed) {
      for (const r of db.registrations)
        if (r.eventId === id && r.status === "REGISTERED") notify(r.userId, id, "EVENT_UPDATED");
    }
    return toEvent(e, viewer);
  },
  publishEvent(id: string): EventItem {
    const viewer = requireUser();
    const e = findOwn(id, viewer);
    if (e.status !== "DRAFT") throw new ApiError(409, "EVENT_NOT_OPEN", "下書きのときだけ公開できます");
    if (started(e))
      throw new ApiError(400, "VALIDATION_FAILED", "開始の日時を直してから公開してください", {
        startsAt: ["開始の日時を直してから公開してください"],
      });
    e.status = "PUBLISHED";
    e.publishedAt = new Date().toISOString();
    return toEvent(e, viewer);
  },
  cancelEvent(id: string): EventItem {
    const viewer = requireUser();
    const e = findOwn(id, viewer);
    if (e.status !== "PUBLISHED" || started(e))
      throw new ApiError(409, "EVENT_NOT_OPEN", "開始の前の、公開中のイベントだけを中止できます");
    e.status = "CANCELED";
    for (const r of db.registrations)
      if (r.eventId === id && r.status === "REGISTERED") notify(r.userId, id, "EVENT_CANCELED");
    return toEvent(e, viewer);
  },
  deleteEvent(id: string) {
    const viewer = requireUser();
    const e = findOwn(id, viewer);
    if (e.registeredCount > 0)
      throw new ApiError(409, "HAS_REGISTRATIONS", "申し込みがあるので削除できません。中止にしてください");
    db.events = db.events.filter((x) => x !== e);
    db.registrations = db.registrations.filter((r) => r.eventId !== id);
    db.notifications = db.notifications.filter((n) => n.eventId !== id);
    db.questions = db.questions.filter((q) => q.eventId !== id);
    db.announcements = db.announcements.filter((a) => a.eventId !== id);
    db.feedbacks = db.feedbacks.filter((f) => f.eventId !== id);
  },

  // ---- 04 申し込み ----

  register(id: string, asUserId?: string) {
    const viewer = asUserId ?? requireUser();
    const e = findVisible(id, viewer);
    // 判定の順番は機能定義書 04 4.1 のとおり
    if (e.organizerId === viewer) throw new ApiError(409, "OWN_EVENT", "自分が主催するイベントには申し込めません");
    if (e.status !== "PUBLISHED") throw new ApiError(409, "EVENT_NOT_OPEN", "このイベントは申し込みを受け付けていません");
    if (Date.parse(e.deadlineAt) <= now()) throw new ApiError(409, "DEADLINE_PASSED", "申込の締め切りを過ぎました");
    if (isRegistered(id, viewer)) throw new ApiError(409, "ALREADY_REGISTERED", "すでに申し込んでいます");
    if (e.registeredCount >= e.capacity) throw new ApiError(409, "EVENT_FULL", "満席になったため申し込めませんでした");
    e.registeredCount++;
    const t = new Date().toISOString();
    const row = db.registrations.find((r) => r.eventId === id && r.userId === viewer);
    if (row) Object.assign(row, { status: "REGISTERED", registeredAt: t, canceledAt: null } satisfies Partial<RegistrationRow>);
    else db.registrations.push({ eventId: id, userId: viewer, status: "REGISTERED", registeredAt: t, canceledAt: null, createdAt: t });
    notify(viewer, id, "REGISTRATION_CONFIRMED");
    notify(e.organizerId, id, "NEW_REGISTRATION", viewer);
    return { registeredCount: e.registeredCount, remainingSeats: e.capacity - e.registeredCount };
  },
  cancelRegistration(id: string) {
    const viewer = requireUser();
    const e = findVisible(id, viewer);
    if (e.status === "CANCELED") throw new ApiError(409, "EVENT_NOT_OPEN", "中止になったイベントです");
    if (started(e)) throw new ApiError(409, "DEADLINE_PASSED", "開始したイベントはキャンセルできません");
    const row = db.registrations.find((r) => r.eventId === id && r.userId === viewer && r.status === "REGISTERED");
    if (!row) throw new ApiError(409, "NOT_REGISTERED", "このイベントには申し込んでいません");
    row.status = "CANCELED";
    row.canceledAt = new Date().toISOString();
    e.registeredCount--;
    notify(e.organizerId, id, "REGISTRATION_CANCELED", viewer);
    return { registeredCount: e.registeredCount, remainingSeats: e.capacity - e.registeredCount };
  },
  myRegistrations(tab: "upcoming" | "past", cursor?: string | null): Page<EventItem> {
    const viewer = requireUser();
    const ids = new Set(db.registrations.filter((r) => r.userId === viewer && r.status === "REGISTERED").map((r) => r.eventId));
    const list = db.events.filter((e) => ids.has(e.id) && (tab === "past" ? ended(e) && e.status !== "CANCELED" : !ended(e)));
    list.sort((a, b) => (tab === "past" ? b.startsAt.localeCompare(a.startsAt) : a.startsAt.localeCompare(b.startsAt)));
    return page(list.map((e) => toEvent(e, viewer, false)), cursor);
  },

  // ---- 05 主催者の画面 ----

  myEvents(tab: MyEventsTab, cursor?: string | null) {
    const viewer = requireUser();
    const mine = db.events.filter((e) => e.organizerId === viewer);
    const tabOf = (e: EventRow): MyEventsTab =>
      e.status === "DRAFT" ? "draft" : e.status === "CANCELED" ? "canceled" : ended(e) ? "ended" : "published";
    const counts = { draft: 0, published: 0, canceled: 0, ended: 0 };
    for (const e of mine) counts[tabOf(e)]++;
    const list = mine.filter((e) => tabOf(e) === tab);
    if (tab === "draft") list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (tab === "published") list.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    else list.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    return { ...page(list.map((e) => toEvent(e, viewer, false)), cursor), counts };
  },
  participants(id: string): { registered: Participant[]; canceled: Participant[] } {
    const viewer = requireUser();
    findOwn(id, viewer);
    const rows = db.registrations.filter((r) => r.eventId === id);
    const to = (r: RegistrationRow): Participant => ({ user: user(r.userId), registeredAt: r.registeredAt, canceledAt: r.canceledAt });
    return {
      registered: rows.filter((r) => r.status === "REGISTERED").sort((a, b) => a.registeredAt.localeCompare(b.registeredAt)).map(to),
      canceled: rows.filter((r) => r.status === "CANCELED").sort((a, b) => (a.canceledAt ?? "").localeCompare(b.canceledAt ?? "")).map(to),
    };
  },
  stats(id: string): EventStats {
    const viewer = requireUser();
    const e = findOwn(id, viewer);
    const rows = db.registrations.filter((r) => r.eventId === id);
    // 日ごとの申込数は「初めて申し込んだ日(日本時間)」で数える(データ設計 4.7)
    const byDay = new Map<string, number>();
    for (const r of rows) byDay.set(jstDateKey(r.createdAt), (byDay.get(jstDateKey(r.createdAt)) ?? 0) + 1);
    const first = e.publishedAt ?? e.createdAt;
    const last = new Date(Math.min(now(), Date.parse(e.startsAt))).toISOString();
    const daily: EventStats["daily"] = [];
    for (let d = toJst(first); jstDateKey(toIsoUtc(d)) <= jstDateKey(last); d = addDays(d, 1)) {
      const key = jstDateKey(toIsoUtc(d));
      daily.push({ date: key, count: byDay.get(key) ?? 0 });
      if (daily.length > 120) break;
    }
    return {
      registeredCount: e.registeredCount,
      canceledCount: rows.filter((r) => r.status === "CANCELED").length,
      capacity: e.capacity,
      fillRate: Math.round((e.registeredCount / e.capacity) * 100),
      daily,
    };
  },

  // ---- 06 通知 ----

  notifications(cursor?: string | null): Page<NotificationItem> {
    const viewer = requireUser();
    const list = db.notifications
      .filter((n) => n.userId === viewer)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id));
    return page(list.map(toNotification), cursor);
  },
  unreadCount(): number {
    const viewer = requireUser();
    return db.notifications.filter((n) => n.userId === viewer && !n.readAt).length;
  },
  markRead(ids: string[]): number {
    const viewer = requireUser();
    const t = new Date().toISOString();
    // 自分の通知だけを変える。ほかの人の ID は無視する
    for (const n of db.notifications) if (n.userId === viewer && ids.includes(n.id) && !n.readAt) n.readAt = t;
    return unreadCount();
  },

  // ---- 07 カレンダー ----

  calendar(from: string, to: string, scope: "all" | "mine"): { items: CalendarItem[]; truncated: boolean } {
    const viewer = requireUser();
    const items = db.events
      .filter((e) => e.startsAt < to && e.endsAt > from)
      .filter((e) =>
        scope === "all"
          ? e.status === "PUBLISHED"
          : e.organizerId === viewer || isRegistered(e.id, viewer),
      )
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((e): CalendarItem => ({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        status: e.status,
        role: e.organizerId === viewer ? "ORGANIZER" : isRegistered(e.id, viewer) ? "REGISTERED" : "NONE",
      }));
    return { items: items.slice(0, 500), truncated: items.length > 500 };
  },

  // ---- 08 やり取り ----

  questions(eventId: string): Question[] {
    const viewer = requireUser();
    const e = findVisible(eventId, viewer);
    return db.questions
      .filter((q) => q.eventId === eventId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((q) => ({
        id: q.id,
        body: q.body,
        author: user(q.userId),
        answer: q.answer,
        answeredAt: q.answeredAt,
        createdAt: q.createdAt,
        // 本人は答えの前だけ、主催者はいつでも消せる
        canDelete: e.organizerId === viewer || (q.userId === viewer && q.answer === null),
      }));
  },
  askQuestion(eventId: string, body: string) {
    const viewer = requireUser();
    const e = findVisible(eventId, viewer);
    if (e.organizerId === viewer) throw new ApiError(403, "FORBIDDEN", "主催者は自分のイベントに質問できません");
    requireOpen(e);
    db.questions.push({ id: String(db.seq++), eventId, userId: viewer, body, answer: null, answeredAt: null, createdAt: new Date().toISOString() });
    notify(e.organizerId, eventId, "QUESTION_POSTED", viewer);
  },
  answerQuestion(questionId: string, answer: string) {
    const viewer = requireUser();
    const q = db.questions.find((x) => x.id === questionId);
    if (!q) throw new ApiError(404, "NOT_FOUND", "見つかりません");
    const e = findOwn(q.eventId, viewer);
    requireOpen(e);
    const first = q.answer === null;
    q.answer = answer;
    q.answeredAt = new Date().toISOString();
    // 通知は初めて答えたときだけ(機能一覧 3.7)
    if (first) notify(q.userId, e.id, "QUESTION_ANSWERED");
  },
  deleteQuestion(questionId: string) {
    const viewer = requireUser();
    const q = db.questions.find((x) => x.id === questionId);
    if (!q) throw new ApiError(404, "NOT_FOUND", "見つかりません");
    const e = findVisible(q.eventId, viewer);
    if (e.organizerId !== viewer) {
      if (q.userId !== viewer) throw new ApiError(403, "FORBIDDEN", "この質問は消せません");
      if (q.answer !== null) throw new ApiError(409, "QUESTION_ALREADY_ANSWERED", "答えがついた質問は消せません");
    }
    db.questions = db.questions.filter((x) => x !== q);
  },

  announcements(eventId: string): Announcement[] {
    const viewer = requireUser();
    const e = findVisible(eventId, viewer);
    if (e.organizerId !== viewer && !isRegistered(eventId, viewer))
      throw new ApiError(403, "FORBIDDEN", "お知らせは、申し込み中の人と主催者だけが見られます");
    return db.announcements
      .filter((a) => a.eventId === eventId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ id, title, body, recipientCount, createdAt }) => ({ id, title, body, recipientCount, createdAt }));
  },
  recipientCount(eventId: string): number {
    const viewer = requireUser();
    findOwn(eventId, viewer);
    return db.registrations.filter((r) => r.eventId === eventId && r.status === "REGISTERED").length;
  },
  sendAnnouncement(eventId: string, v: { title: string; body: string }): number {
    const viewer = requireUser();
    const e = findOwn(eventId, viewer);
    requireOpen(e);
    const to = db.registrations.filter((r) => r.eventId === eventId && r.status === "REGISTERED");
    if (to.length === 0) throw new ApiError(409, "NO_RECIPIENTS", "申し込み中の人がいないため、送れません");
    db.announcements.push({ id: String(db.seq++), eventId, ...v, recipientCount: to.length, createdAt: new Date().toISOString() });
    // 本番はここでメールも送る(手元はログ。機能定義書 08 4.2)
    for (const r of to) notify(r.userId, eventId, "ANNOUNCEMENT");
    return to.length;
  },

  myInquiries(cursor?: string | null): Page<Inquiry> {
    const viewer = requireUser();
    const list = db.inquiries.filter((i) => i.userId === viewer).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return page(list.map(toInquiry), cursor);
  },
  createInquiry(v: { category: InquiryCategory; subject: string; body: string }): Inquiry {
    const viewer = requireUser();
    const t = new Date().toISOString();
    const row: InquiryRow = { id: String(db.seq++), userId: viewer, ...v, status: "OPEN", authorReadAt: t, createdAt: t };
    db.inquiries.push(row);
    return toInquiry(row);
  },
  getInquiry(id: string): InquiryDetail {
    const viewer = requireUser();
    const i = findInquiry(id, viewer);
    // 本人が開いたら「新しい返信」の札を消す
    if (i.userId === viewer) i.authorReadAt = new Date().toISOString();
    const replies = db.inquiryReplies
      .filter((r) => r.inquiryId === id)
      .map((r) => ({
        id: r.id,
        fromOperator: r.fromOperator,
        // 運営者の返信には、運営者の名前を出さない
        author: r.fromOperator ? null : user(r.userId),
        body: r.body,
        createdAt: r.createdAt,
      }));
    return { ...toInquiry(i), replies };
  },
  replyInquiry(id: string, body: string) {
    const viewer = requireUser();
    const i = findInquiry(id, viewer);
    if (i.status === "CLOSED") throw new ApiError(409, "INQUIRY_CLOSED", "この問い合わせは完了しています");
    // 本人の返信は本人として扱う(運営者が自分の問い合わせに書いたときも)
    const fromOperator = i.userId !== viewer && isOperator(viewer);
    db.inquiryReplies.push({ id: String(db.seq++), inquiryId: id, userId: viewer, fromOperator, body, createdAt: new Date().toISOString() });
    if (fromOperator) {
      if (i.status === "OPEN") i.status = "IN_PROGRESS";
      notifyInquiry(i.userId, id);
    }
  },
  operatorInquiries(status: InquiryStatus, cursor?: string | null): Page<Inquiry> & { counts: Record<InquiryStatus, number> } {
    requireOperator();
    const counts = { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 };
    for (const i of db.inquiries) counts[i.status]++;
    // 待たせている順(古い順)
    const list = db.inquiries.filter((i) => i.status === status).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { ...page(list.map(toInquiry), cursor), counts };
  },
  setInquiryStatus(id: string, status: InquiryStatus) {
    requireOperator();
    const i = db.inquiries.find((x) => x.id === id);
    if (!i) throw new ApiError(404, "NOT_FOUND", "見つかりません");
    i.status = status;
  },

  sendFeedback(eventId: string, v: { rating: number; comment: string }) {
    const viewer = requireUser();
    const e = findVisible(eventId, viewer);
    if (e.organizerId === viewer || !isRegistered(eventId, viewer))
      throw new ApiError(403, "FORBIDDEN", "アンケートは、参加した人だけが送れます");
    if (!feedbackOpen(e)) throw new ApiError(409, "FEEDBACK_NOT_OPEN", "アンケートを送れる期間ではありません");
    if (db.feedbacks.some((f) => f.eventId === eventId && f.userId === viewer))
      throw new ApiError(409, "FEEDBACK_ALREADY_SENT", "このイベントのアンケートは送信済みです");
    db.feedbacks.push({ id: String(db.seq++), eventId, userId: viewer, rating: v.rating, comment: v.comment || null, createdAt: new Date().toISOString() });
  },
  feedbackSummary(eventId: string): FeedbackSummary {
    const viewer = requireUser();
    findOwn(eventId, viewer);
    const rows = db.feedbacks.filter((f) => f.eventId === eventId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const f of rows) distribution[String(f.rating) as keyof typeof distribution]++;
    const sum = rows.reduce((t, f) => t + f.rating, 0);
    return {
      count: rows.length,
      average: rows.length ? Math.round((sum / rows.length) * 10) / 10 : null,
      distribution,
      // 誰が書いたかは返さない(user_id を入れない)
      items: rows.map((f) => ({ id: f.id, rating: f.rating, comment: f.comment, createdAt: f.createdAt })),
    };
  },

  // ---- デモの操作盤 ----

  demo: {
    reset() {
      db = createSeed();
    },
    users() {
      return db.users.slice(0, 4).map((u) => ({ id: u.id, displayName: u.displayName, email: u.email }));
    },
    switchUser(id: string | null) {
      if (id) sessionStorage.setItem(SESSION_KEY, id);
      else sessionStorage.removeItem(SESSION_KEY);
    },
    /** ほかの人が、自分が主催するイベントに申し込んだことにする(リアルタイムの通知の確かめ) */
    someoneRegisters(): string | null {
      const viewer = requireUser();
      const target = db.events.find(
        (e) => e.organizerId === viewer && e.status === "PUBLISHED" && !started(e) && e.registeredCount < e.capacity && Date.parse(e.deadlineAt) > now(),
      );
      if (!target) return null;
      const candidate = db.users.find((u) => u.id !== viewer && Number(u.id) >= 100 && !db.registrations.some((r) => r.eventId === target.id && r.userId === u.id));
      if (!candidate) return null;
      server.register(target.id, candidate.id);
      return `${candidate.displayName}さんが『${target.title}』に申し込みました`;
    },
  },
};

function unreadCount() {
  const viewer = currentUserId();
  return db.notifications.filter((n) => n.userId === viewer && !n.readAt).length;
}
