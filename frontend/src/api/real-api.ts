// 画面からサーバーを呼ぶ関数の、本物の形(VITE_API_MODE=real。CR-004)。
// 段階0で health、段階1でログインとプロフィール、段階2でイベント、段階3で探す、段階4で申し込み、段階5で主催者の画面、
// 段階6で通知を本物にした。ほかは、段階7・8で機能を作るたびに、notYet を request の呼び出しに替える。
// ダミー(src/mock)は読み込まない(組み立てた画面にダミーのデータを入れない。AP-15)。
// 下の import type は型だけで、組み立てた出力には入らない
import type { Api } from "./mock-api";
import { toSearchParams } from "../lib/event-query";
import { request, requestBlob } from "./http";
import { subscribeRealtime } from "./realtime";
import {
  ApiError,
  type CalendarItem,
  type Category,
  type EventInput,
  type EventItem,
  type EventStats,
  type Me,
  type MyEventsTab,
  type NotificationItem,
  type Page,
  type Participant,
  type UserProfile,
} from "./types";

/** まだ作っていない機能。サーバーは呼ばず、画面が止まらないようにエラーで返す(AP-13) */
const notYet = (): Promise<never> =>
  Promise.reject(new ApiError(0, "NOT_IMPLEMENTED", "この機能はまだ作っていません"));

/** サーバーが返すイベント(機能定義書 02 7章)。質問・お知らせ・アンケートの項目は段階8で足す */
type ServerEvent = Omit<EventItem, "questionCount" | "canAnnounce" | "feedback">;

/**
 * 段階8で足す項目を埋めて、画面の形にそろえる(AP-23)。
 * お知らせを送れるかは、決まり(主催者で、公開中で、終わる前。機能定義書 08 7章)どおりに計算する。
 * いつも false にすると、公開中のイベントでも「終わったか中止のイベントです」と間違った理由が出るため
 */
function toEventItem(e: ServerEvent): EventItem {
  return {
    ...e,
    questionCount: 0,
    canAnnounce: e.isOrganizer && e.status === "PUBLISHED" && e.availability !== "ENDED",
    feedback: null,
  };
}

const toPage = (page: Page<ServerEvent>): Page<EventItem> => ({
  items: page.items.map(toEventItem),
  nextCursor: page.nextCursor,
});

/** 既読にするとき、1回に送れる数(機能定義書 06 7章) */
const MAX_READ_IDS = 100;

/** 続きの印を ?cursor=… にする */
const cursorQuery = (cursor?: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : "");

const eventPath = (id: string) => `/events/${encodeURIComponent(id)}`;

export const api: Api = {
  health: () => request<{ status: "ok" }>("GET", "/health"),
  // 段階1(機能定義書 01 7章)
  auth: {
    me: () => request<Me>("GET", "/auth/me"),
    login: (email, password) => request<Me>("POST", "/auth/login", { email, password }),
    // パスワード(確認)は送らない(画面だけで確かめる)
    signup: ({ inviteCode, email, displayName, password }) =>
      request<Me>("POST", "/auth/register", { inviteCode, email, displayName, password }),
    logout: () => request<void>("POST", "/auth/logout"),
  },
  users: {
    get: (id) => request<UserProfile>("GET", `/users/${encodeURIComponent(id)}`),
    // 段階2(機能定義書 01 F-05)
    events: async (id, cursor) =>
      toPage(await request<Page<ServerEvent>>("GET", `/users/${encodeURIComponent(id)}/events${cursorQuery(cursor)}`)),
    updateProfile: (v) => request<Me>("PATCH", "/me/profile", { displayName: v.displayName, bio: v.bio }),
  },
  // 段階2(機能定義書 02 7章)
  categories: () => request<Category[]>("GET", "/categories"),
  tags: (prefix) => request<string[]>("GET", `/tags?prefix=${encodeURIComponent(prefix)}`),
  events: {
    // 段階3(機能定義書 03 7章)。条件は URL と同じ形(toSearchParams)で送り、続きの印を後ろに付ける(AP-24)
    list: async (q, cursor) => {
      const params = toSearchParams(q);
      if (cursor) params.set("cursor", cursor);
      const query = params.toString();
      return toPage(await request<Page<ServerEvent>>("GET", `/events${query ? `?${query}` : ""}`));
    },
    get: async (id) => toEventItem(await request<ServerEvent>("GET", eventPath(id))),
    create: async (input: EventInput, publish: boolean) =>
      toEventItem(await request<ServerEvent>("POST", "/events", { ...input, publish })),
    update: async (id, input) => toEventItem(await request<ServerEvent>("PATCH", eventPath(id), input)),
    publish: async (id) => toEventItem(await request<ServerEvent>("POST", `${eventPath(id)}/publish`)),
    cancel: async (id) => toEventItem(await request<ServerEvent>("POST", `${eventPath(id)}/cancel`)),
    remove: (id) => request<void>("DELETE", eventPath(id)),
  },
  // 段階4(機能定義書 04 7章)。申し込みは1人1イベントに1つなので、パスは registration(単数)
  registrations: {
    register: (eventId) =>
      request<{ registeredCount: number; remainingSeats: number }>("POST", `${eventPath(eventId)}/registration`),
    cancel: (eventId) =>
      request<{ registeredCount: number; remainingSeats: number }>("DELETE", `${eventPath(eventId)}/registration`),
    mine: async (tab, cursor) => {
      const params = new URLSearchParams({ tab });
      if (cursor) params.set("cursor", cursor);
      return toPage(await request<Page<ServerEvent>>("GET", `/me/registrations?${params.toString()}`));
    },
  },
  // 段階5(機能定義書 05 7章)。タブごとの件数(counts)は、そのまま返す
  organizer: {
    events: async (tab, cursor) => {
      const params = new URLSearchParams({ tab });
      if (cursor) params.set("cursor", cursor);
      const page = await request<Page<ServerEvent> & { counts: Record<MyEventsTab, number> }>(
        "GET",
        `/me/events?${params.toString()}`,
      );
      return { ...toPage(page), counts: page.counts };
    },
    participants: (eventId) =>
      request<{ registered: Participant[]; canceled: Participant[] }>("GET", `${eventPath(eventId)}/participants`),
    csv: (eventId) => requestBlob(`${eventPath(eventId)}/participants.csv`),
    stats: (eventId) => request<EventStats>("GET", `${eventPath(eventId)}/stats`),
  },
  // 段階6(機能定義書 06 7章)
  notifications: {
    list: (cursor) => request<Page<NotificationItem>>("GET", `/notifications${cursorQuery(cursor)}`),
    unreadCount: async () => (await request<{ unreadCount: number }>("GET", "/notifications/unread-count")).unreadCount,
    // サーバーは1回に100件まで受け取るので、分けて送る。返すのは最後の未読の数
    markRead: async (ids) => {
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
  calendar: (from, to, scope) =>
    request<{ items: CalendarItem[]; truncated: boolean }>(
      "GET",
      `/calendar?${new URLSearchParams({ from, to, scope }).toString()}`,
    ),
  questions: { list: notYet, ask: notYet, answer: notYet, remove: notYet },
  announcements: { list: notYet, recipientCount: notYet, send: notYet },
  inquiries: { mine: notYet, create: notYet, get: notYet, reply: notYet },
  operator: { inquiries: notYet, setStatus: notYet },
  feedback: { send: notYet, summary: notYet },
  // デモの操作盤と見本は出さない
  demo: null,
};
