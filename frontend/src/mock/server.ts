// 試作のサーバーの代わり。機能定義書 01〜07 の決まり(判定の順番、エラーの code、返す形)で動く。
// データはブラウザのメモリだけに持つので、再読み込みすると最初に戻る
import {
  ApiError,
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
import { createSeed, DEMO_INVITE_CODE, type Db, type EventRow, type RegistrationRow } from "./seed";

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
  const row = {
    id: String(db.seq++),
    userId,
    eventId,
    type,
    actorId,
    eventTitle: ev.title,
    readAt: null,
    createdAt: new Date().toISOString(),
  };
  db.notifications.push(row);
  // COMMIT のあとで、受け取る人が画面を開いていれば送る
  if (userId === currentUserId()) {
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
  };
}

function toNotification(n: Db["notifications"][number]): NotificationItem {
  return {
    id: n.id,
    type: n.type,
    event: { id: n.eventId, title: n.eventTitle },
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

const now = () => Date.now();
const started = (e: EventRow) => Date.parse(e.startsAt) <= now();
const ended = (e: EventRow) => Date.parse(e.endsAt) <= now();

// ---- 01 新規登録とログイン ----

function toMe(id: string): Me {
  const u = db.users.find((x) => x.id === id)!;
  return { id: u.id, displayName: u.displayName, bio: u.bio, email: u.email };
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
