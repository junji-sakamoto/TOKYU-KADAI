// 画面からサーバーを呼ぶ関数(機能定義書 01〜08 の 7章の窓口)。
// 画面の試作で使ったブラウザの中のダミーは、段階8の終わりに消した(CR-004)
import { toSearchParams } from "../lib/event-query";
import { request, requestBlob } from "./http";
import { subscribeRealtime } from "./realtime";
import type {
  Announcement,
  CalendarItem,
  Category,
  EventInput,
  EventItem,
  EventQuery,
  EventStats,
  FeedbackComment,
  FeedbackSummary,
  Inquiry,
  InquiryCategory,
  InquiryDetail,
  InquiryReply,
  InquiryStatus,
  Me,
  MyEventsTab,
  NotificationItem,
  Page,
  Participant,
  Question,
  UserProfile,
} from "./types";

/** 既読にするとき、1回に送れる数(機能定義書 06 7章) */
const MAX_READ_IDS = 100;

/** 続きの印を ?cursor=… にする */
const cursorQuery = (cursor?: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : "");

const eventPath = (id: string) => `/events/${encodeURIComponent(id)}`;

const questionPath = (id: string) => `/questions/${encodeURIComponent(id)}`;
const inquiryPath = (id: string) => `/inquiries/${encodeURIComponent(id)}`;

/** 条件と続きの印を ?名前=値&cursor=… にする */
function pageQuery(conditions: Record<string, string>, cursor?: string | null): string {
  const params = new URLSearchParams(conditions);
  if (cursor) params.set("cursor", cursor);
  return `?${params.toString()}`;
}

export const api = {
  health: () => request<{ status: "ok" }>("GET", "/health"),
  // 段階1(機能定義書 01 7章)
  auth: {
    me: () => request<Me>("GET", "/auth/me"),
    login: (email: string, password: string) => request<Me>("POST", "/auth/login", { email, password }),
    // パスワード(確認)は送らない(画面だけで確かめる)
    signup: ({ inviteCode, email, displayName, password }: { inviteCode: string; email: string; displayName: string; password: string }) =>
      request<Me>("POST", "/auth/register", { inviteCode, email, displayName, password }),
    logout: () => request<void>("POST", "/auth/logout"),
  },
  users: {
    get: (id: string) => request<UserProfile>("GET", `/users/${encodeURIComponent(id)}`),
    // 段階2(機能定義書 01 F-05)
    events: (id: string, cursor?: string | null) =>
      request<Page<EventItem>>("GET", `/users/${encodeURIComponent(id)}/events${cursorQuery(cursor)}`),
    updateProfile: (v: { displayName: string; bio: string }) =>
      request<Me>("PATCH", "/me/profile", { displayName: v.displayName, bio: v.bio }),
  },
  // 段階2(機能定義書 02 7章)
  categories: () => request<Category[]>("GET", "/categories"),
  tags: (prefix: string) => request<string[]>("GET", `/tags?prefix=${encodeURIComponent(prefix)}`),
  events: {
    // 段階3(機能定義書 03 7章)。条件は URL と同じ形(toSearchParams)で送り、続きの印を後ろに付ける(AP-24)
    list: (q: EventQuery, cursor?: string | null) => {
      const params = toSearchParams(q);
      if (cursor) params.set("cursor", cursor);
      const query = params.toString();
      return request<Page<EventItem>>("GET", `/events${query ? `?${query}` : ""}`);
    },
    get: (id: string) => request<EventItem>("GET", eventPath(id)),
    create: (input: EventInput, publish: boolean) => request<EventItem>("POST", "/events", { ...input, publish }),
    update: (id: string, input: EventInput) => request<EventItem>("PATCH", eventPath(id), input),
    publish: (id: string) => request<EventItem>("POST", `${eventPath(id)}/publish`),
    cancel: (id: string) => request<EventItem>("POST", `${eventPath(id)}/cancel`),
    remove: (id: string) => request<void>("DELETE", eventPath(id)),
  },
  // 段階4(機能定義書 04 7章)。申し込みは1人1イベントに1つなので、パスは registration(単数)
  registrations: {
    register: (eventId: string) =>
      request<{ registeredCount: number; remainingSeats: number }>("POST", `${eventPath(eventId)}/registration`),
    cancel: (eventId: string) =>
      request<{ registeredCount: number; remainingSeats: number }>("DELETE", `${eventPath(eventId)}/registration`),
    mine: (tab: "upcoming" | "past", cursor?: string | null) =>
      request<Page<EventItem>>("GET", `/me/registrations${pageQuery({ tab }, cursor)}`),
  },
  // 段階5(機能定義書 05 7章)
  organizer: {
    events: (tab: MyEventsTab, cursor?: string | null) =>
      request<Page<EventItem> & { counts: Record<MyEventsTab, number> }>("GET", `/me/events${pageQuery({ tab }, cursor)}`),
    participants: (eventId: string) =>
      request<{ registered: Participant[]; canceled: Participant[] }>("GET", `${eventPath(eventId)}/participants`),
    csv: (eventId: string) => requestBlob(`${eventPath(eventId)}/participants.csv`),
    stats: (eventId: string) => request<EventStats>("GET", `${eventPath(eventId)}/stats`),
  },
  // 段階6(機能定義書 06 7章)
  notifications: {
    list: (cursor?: string | null) => request<Page<NotificationItem>>("GET", `/notifications${cursorQuery(cursor)}`),
    unreadCount: async () => (await request<{ unreadCount: number }>("GET", "/notifications/unread-count")).unreadCount,
    // サーバーは1回に100件まで受け取るので、分けて送る。返すのは最後の未読の数
    markRead: async (ids: string[]) => {
      let unreadCount = 0;
      for (let i = 0; i === 0 || i < ids.length; i += MAX_READ_IDS) {
        const chunk = ids.slice(i, i + MAX_READ_IDS);
        ({ unreadCount } = await request<{ unreadCount: number }>("POST", "/notifications/read", { ids: chunk }));
      }
      return unreadCount;
    },
    // リアルタイムの通知(Socket.IO の notification:new)
    subscribe: subscribeRealtime,
  },
  // 段階7(機能定義書 07 7章)
  calendar: (from: string, to: string, scope: "all" | "mine") =>
    request<{ items: CalendarItem[]; truncated: boolean }>(
      "GET",
      `/calendar?${new URLSearchParams({ from, to, scope }).toString()}`,
    ),
  // 段階8(機能定義書 08 7章)
  questions: {
    list: (eventId: string, cursor?: string | null) =>
      request<Page<Question>>("GET", `${eventPath(eventId)}/questions${cursorQuery(cursor)}`),
    ask: (eventId: string, body: string) => request<Question>("POST", `${eventPath(eventId)}/questions`, { body }),
    answer: (id: string, answer: string) => request<Question>("PUT", `${questionPath(id)}/answer`, { answer }),
    remove: (id: string) => request<void>("DELETE", questionPath(id)),
  },
  announcements: {
    list: async (eventId: string) =>
      (await request<{ items: Announcement[] }>("GET", `${eventPath(eventId)}/announcements`)).items,
    send: (eventId: string, v: { title: string; body: string }) =>
      request<Announcement>("POST", `${eventPath(eventId)}/announcements`, v),
  },
  inquiries: {
    mine: (cursor?: string | null) => request<Page<Inquiry>>("GET", `/me/inquiries${cursorQuery(cursor)}`),
    create: (v: { category: InquiryCategory; subject: string; body: string }) => request<Inquiry>("POST", "/inquiries", v),
    get: (id: string) => request<InquiryDetail>("GET", inquiryPath(id)),
    reply: (id: string, body: string) => request<InquiryReply>("POST", `${inquiryPath(id)}/replies`, { body }),
  },
  operator: {
    inquiries: (status: InquiryStatus, cursor?: string | null) =>
      request<Page<Inquiry> & { counts: Record<InquiryStatus, number> }>(
        "GET",
        `/operator/inquiries${pageQuery({ status }, cursor)}`,
      ),
    setStatus: (id: string, status: InquiryStatus) => request<Inquiry>("PATCH", `/operator${inquiryPath(id)}`, { status }),
  },
  feedback: {
    send: (eventId: string, v: { rating: number; comment: string }) =>
      request<void>("POST", `${eventPath(eventId)}/feedback`, v),
    summary: (eventId: string, cursor?: string | null) =>
      request<FeedbackSummary & Page<FeedbackComment>>("GET", `/me${eventPath(eventId)}/feedback${cursorQuery(cursor)}`),
  },
};
