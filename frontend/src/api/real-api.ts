// 画面からサーバーを呼ぶ関数の、本物の形(VITE_API_MODE=real。CR-004)。
// 段階0で本物にしたのは health だけ。ほかは、段階1〜8で機能を作るたびに、notYet を request の呼び出しに替える。
// ダミー(src/mock)は読み込まない(組み立てた画面にダミーのデータを入れない。AP-15)。
// 下の import type は型だけで、組み立てた出力には入らない
import type { Api } from "./mock-api";
import { request } from "./http";
import { ApiError } from "./types";

/** まだ作っていない機能。サーバーは呼ばず、画面が止まらないようにエラーで返す(AP-13) */
const notYet = (): Promise<never> =>
  Promise.reject(new ApiError(0, "NOT_IMPLEMENTED", "この機能はまだ作っていません"));

export const api: Api = {
  health: () => request<{ status: "ok" }>("GET", "/health"),
  auth: { me: notYet, login: notYet, signup: notYet, logout: notYet },
  users: { get: notYet, events: notYet, updateProfile: notYet },
  categories: notYet,
  tags: notYet,
  events: {
    list: notYet,
    get: notYet,
    create: notYet,
    update: notYet,
    publish: notYet,
    cancel: notYet,
    remove: notYet,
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
