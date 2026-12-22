// 画面からサーバーを呼ぶ関数の、ダミーの形(VITE_API_MODE=mock。CR-004)。
// ブラウザの中のダミー(src/mock)を呼ぶ。少し待ってから返し、読み込み中の表示も確かめられるようにする。
// 本物の形は real-api.ts。どちらを使うかは vite.config.ts が決める。
// 段階1〜8で本物を作った機能も、ここは残す(段階8の終わりに、ダミーとデモの操作盤と一緒に消す)
import { server, subscribeNotifications } from "../mock/server";
import { DEMO_INVITE_CODE, DEMO_PASSWORD } from "../mock/seed";
import { participantsCsv } from "../lib/csv";
import type { EventInput, EventQuery, InquiryCategory, InquiryStatus, MyEventsTab } from "./types";

const DELAY_MS = 250;

/** ダミーを呼び、少し待ってから返す。エラーも同じく少し待ってから投げる */
function call<T>(fn: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(structuredClone(fn()));
      } catch (e) {
        reject(e);
      }
    }, DELAY_MS);
  });
}

export const api = {
  health: () => call(() => ({ status: "ok" as const })),
  auth: {
    me: () => call(() => server.me()),
    login: (email: string, password: string) => call(() => server.login(email, password)),
    signup: (v: { inviteCode: string; email: string; displayName: string; password: string }) =>
      call(() => server.signup(v)),
    logout: () => call(() => server.logout()),
  },
  users: {
    get: (id: string) => call(() => server.getUser(id)),
    events: (id: string, cursor?: string | null) => call(() => server.userEvents(id, cursor)),
    updateProfile: (v: { displayName: string; bio: string }) => call(() => server.updateProfile(v)),
  },
  categories: () => call(() => server.categories()),
  tags: (prefix: string) => call(() => server.tags(prefix)),
  events: {
    list: (q: EventQuery, cursor?: string | null) => call(() => server.listEvents(q, cursor)),
    get: (id: string) => call(() => server.getEvent(id)),
    create: (input: EventInput, publish: boolean) => call(() => server.createEvent(input, publish)),
    update: (id: string, input: EventInput) => call(() => server.updateEvent(id, input)),
    publish: (id: string) => call(() => server.publishEvent(id)),
    cancel: (id: string) => call(() => server.cancelEvent(id)),
    remove: (id: string) => call(() => server.deleteEvent(id)),
  },
  registrations: {
    register: (eventId: string) => call(() => server.register(eventId)),
    cancel: (eventId: string) => call(() => server.cancelRegistration(eventId)),
    mine: (tab: "upcoming" | "past", cursor?: string | null) => call(() => server.myRegistrations(tab, cursor)),
  },
  organizer: {
    events: (tab: MyEventsTab, cursor?: string | null) => call(() => server.myEvents(tab, cursor)),
    participants: (eventId: string) => call(() => server.participants(eventId)),
    // 本物と同じく、ファイル(Blob)で返す(BOM を残すため。機能定義書 05 4.3)
    csv: (eventId: string): Promise<Blob> =>
      call(() => {
        const p = server.participants(eventId);
        return new Blob([participantsCsv(p.registered, p.canceled)], { type: "text/csv;charset=utf-8" });
      }),
    stats: (eventId: string) => call(() => server.stats(eventId)),
  },
  notifications: {
    list: (cursor?: string | null) => call(() => server.notifications(cursor)),
    unreadCount: () => call(() => server.unreadCount()),
    markRead: (ids: string[]) => call(() => server.markRead(ids)),
    /**
     * リアルタイムの通知を受け取る(本番では Socket.IO の notification:new)。
     * onReconnect は、つなぎ直したときに呼ぶ(本物だけ。ダミーは切れないので呼ばない)
     */
    subscribe: (listener: Parameters<typeof subscribeNotifications>[0], _onReconnect?: () => void) =>
      subscribeNotifications(listener),
  },
  calendar: (from: string, to: string, scope: "all" | "mine") => call(() => server.calendar(from, to, scope)),
  // 08 やり取り
  questions: {
    list: (eventId: string) => call(() => server.questions(eventId)),
    ask: (eventId: string, body: string) => call(() => server.askQuestion(eventId, body)),
    answer: (questionId: string, answer: string) => call(() => server.answerQuestion(questionId, answer)),
    remove: (questionId: string) => call(() => server.deleteQuestion(questionId)),
  },
  announcements: {
    list: (eventId: string) => call(() => server.announcements(eventId)),
    recipientCount: (eventId: string) => call(() => server.recipientCount(eventId)),
    send: (eventId: string, v: { title: string; body: string }) => call(() => server.sendAnnouncement(eventId, v)),
  },
  inquiries: {
    mine: (cursor?: string | null) => call(() => server.myInquiries(cursor)),
    create: (v: { category: InquiryCategory; subject: string; body: string }) => call(() => server.createInquiry(v)),
    get: (id: string) => call(() => server.getInquiry(id)),
    reply: (id: string, body: string) => call(() => server.replyInquiry(id, body)),
  },
  operator: {
    inquiries: (status: InquiryStatus, cursor?: string | null) => call(() => server.operatorInquiries(status, cursor)),
    setStatus: (id: string, status: InquiryStatus) => call(() => server.setInquiryStatus(id, status)),
  },
  feedback: {
    send: (eventId: string, v: { rating: number; comment: string }) => call(() => server.sendFeedback(eventId, v)),
    summary: (eventId: string) => call(() => server.feedbackSummary(eventId)),
  },
  /** 試作のためだけの操作と見本。本物の形では null(画面に出さない) */
  demo: {
    ...server.demo,
    /** ログインと新規登録の画面に出す、デモ用の見本 */
    hints: {
      accounts: [
        { email: "yamada@example.com", name: "山田太郎", note: "主催もする" },
        { email: "sato@example.com", name: "佐藤花子", note: null },
      ],
      password: DEMO_PASSWORD,
      inviteCode: DEMO_INVITE_CODE,
    },
  },
};

/** 画面が使う呼び出しの形。本物の形(real-api.ts)も、この形にそろえる */
export type Api = Omit<typeof api, "demo"> & { demo: (typeof api)["demo"] | null };
