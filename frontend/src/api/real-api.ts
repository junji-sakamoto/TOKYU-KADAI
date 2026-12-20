// 画面からサーバーを呼ぶ関数の、本物の形(VITE_API_MODE=real。CR-004)。
// 段階0で health、段階1でログインとプロフィール、段階2でイベントを本物にした。
// ほかは、段階3〜8で機能を作るたびに、notYet を request の呼び出しに替える。
// ダミー(src/mock)は読み込まない(組み立てた画面にダミーのデータを入れない。AP-15)。
// 下の import type は型だけで、組み立てた出力には入らない
import type { Api } from "./mock-api";
import { request } from "./http";
import {
  ApiError,
  type Category,
  type EventInput,
  type EventItem,
  type EventQuery,
  type Me,
  type Page,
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

/** 続きの印を ?cursor=… にする */
const cursorQuery = (cursor?: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : "");

/** 検索・絞り込み・並べ替えの条件があるか(初めの値の「開始の早い順」は数えない) */
function hasConditions(q: EventQuery): boolean {
  return Object.entries(q).some(([key, value]) => {
    if (key === "sort") return value !== undefined && value !== "start";
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "" && value !== false;
  });
}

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
    // 検索・絞り込み・並べ替えは段階3。条件があるときは、効いたように見せず「まだ作っていない」にする(AP-22)
    list: async (q, cursor) =>
      hasConditions(q) ? notYet() : toPage(await request<Page<ServerEvent>>("GET", `/events${cursorQuery(cursor)}`)),
    get: async (id) => toEventItem(await request<ServerEvent>("GET", eventPath(id))),
    create: async (input: EventInput, publish: boolean) =>
      toEventItem(await request<ServerEvent>("POST", "/events", { ...input, publish })),
    update: async (id, input) => toEventItem(await request<ServerEvent>("PATCH", eventPath(id), input)),
    publish: async (id) => toEventItem(await request<ServerEvent>("POST", `${eventPath(id)}/publish`)),
    cancel: async (id) => toEventItem(await request<ServerEvent>("POST", `${eventPath(id)}/cancel`)),
    remove: (id) => request<void>("DELETE", eventPath(id)),
  },
  registrations: { register: notYet, cancel: notYet, mine: notYet },
  organizer: { events: notYet, participants: notYet, csv: notYet, stats: notYet },
  notifications: {
    list: notYet,
    unreadCount: notYet,
    markRead: notYet,
    // リアルタイムの通知(段階6)。それまでは何も届かない
    subscribe: () => () => {},
  },
  calendar: notYet,
  questions: { list: notYet, ask: notYet, answer: notYet, remove: notYet },
  announcements: { list: notYet, recipientCount: notYet, send: notYet },
  inquiries: { mine: notYet, create: notYet, get: notYet, reply: notYet },
  operator: { inquiries: notYet, setStatus: notYet },
  feedback: { send: notYet, summary: notYet },
  // デモの操作盤と見本は出さない
  demo: null,
};
