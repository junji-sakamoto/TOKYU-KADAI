// E2E で、画面とは別に窓口を呼ぶための道具(段階5の organizer.spec.ts から移した。段階6の notifications.spec.ts でも使う)。
// 窓口は、画面とは別にログインした、テスト専用の入れ物(APIRequestContext)から呼ぶ。画面と同じログインで呼ぶと、
// ログインを延ばす頼みが画面のものとぶつかり、片方が断られるため(延ばすための鍵は1回しか使えない)
import { type APIRequestContext, type Browser, expect, type Page, request } from "@playwright/test";
import { E2E_BASE_URL } from "./constants.ts";
import { jstDate } from "./events.ts";
import { PASSWORD, signedUp } from "./helpers.ts";

/** ログインの違う、もう1つの画面を開く(設定は playwright.config.ts の use と同じにする) */
export async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: E2E_BASE_URL, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  return context.newPage();
}

/** テストの終わりに閉じる、窓口を呼ぶための入れ物 */
const apis: APIRequestContext[] = [];

/**
 * 作った入れ物を閉じる。使うテストのファイルで test.afterEach(disposeApis) とする
 * (ここで afterEach を書くと、読み込みが1回だけのため、2つ目のファイルで動かないことがある)
 */
export async function disposeApis(): Promise<void> {
  await Promise.all(apis.splice(0).map((api) => api.dispose()));
}

/** その人として窓口を呼ぶための入れ物を作り、ログインする */
export async function apiFor(email: string): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL: E2E_BASE_URL, extraHTTPHeaders: { Origin: E2E_BASE_URL } });
  apis.push(api);
  expect((await api.post("/api/auth/login", { data: { email, password: PASSWORD } })).status()).toBe(200);
  return api;
}

/** 窓口を呼ぶ。ログインの期限(E2E では15秒)が切れていてもよいように、先にログインを延ばす */
export async function call(api: APIRequestContext, method: "post" | "delete", path: string, data?: object) {
  expect((await api.post("/api/auth/refresh")).status()).toBe(204);
  const response = await api[method](path, { data });
  expect(response.ok(), `${method} ${path} → ${response.status()}`).toBe(true);
  return response;
}

/** 画面で登録し、窓口を呼ぶための入れ物も作る */
export async function account(page: Page, displayName: string) {
  const { email } = await signedUp(page, { displayName });
  // 画面は、使うまで空のページに移しておく(段階6)。開いたままだと、通知が届いたときに裏で読み直し、ログインの期限
  // (E2E では15秒)が切れていれば延ばす頼みを出す。その途中でテストが画面を移すと、頼みが切れて延ばすための鍵
  // (1回しか使えない)だけが使われ、ログインが切れてしまうため。使うときは、テストが開きたい画面へ移る
  await page.goto("about:blank");
  return { email, api: await apiFor(email) };
}

/** 窓口でオンラインのイベントを作る。publish: false なら下書き。ID を返す */
export async function createEvent(api: APIRequestContext, title: string, publish = true): Promise<string> {
  const startsAt = new Date(`${jstDate(3)}T01:00:00.000Z`);
  const response = await call(api, "post", "/api/events", {
    title,
    description: "主催者の画面の確かめのためのイベントです。",
    categoryId: 1,
    tags: [],
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
    deadlineAt: null,
    format: "ONLINE",
    venue: null,
    onlineUrl: "https://meet.example.com/organizer-room",
    capacity: 10,
    publish,
  });
  return String((await response.json()).id);
}

