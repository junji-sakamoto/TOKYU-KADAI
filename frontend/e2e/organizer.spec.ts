// 段階5：主催者の画面(docs/テスト設計/06_E2E.md E2E-30〜33、受け入れ条件 AC-5-1〜AC-5-5)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。
// 主催者と参加者は、ログインの違う別の画面(browser.newContext)で動かす。イベントと申し込みは窓口で作る。
// 窓口は、画面とは別にログインした、テスト専用の入れ物(APIRequestContext)から呼ぶ。画面と同じログインで呼ぶと、
// ログインを延ばす頼みが画面のものとぶつかり、片方が断られるため(延ばすための鍵は1回しか使えない)。
// 終わったイベントは画面から作れないので、終了のタブは窓口のテスト(03 窓口 OGA-02)で確かめる
import { readFile } from "node:fs/promises";
import { type APIRequestContext, type Browser, expect, type Page, request, test } from "@playwright/test";
import { E2E_BASE_URL } from "./support/constants.ts";
import { jstDate, seriousViolations, uniqueTitle } from "./support/events.ts";
import { collectErrors, PASSWORD, signedUp } from "./support/helpers.ts";

/** ログインの違う、もう1つの画面を開く(設定は playwright.config.ts の use と同じにする) */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: E2E_BASE_URL, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  return context.newPage();
}

/** テストの終わりに閉じる、窓口を呼ぶための入れ物 */
const apis: APIRequestContext[] = [];
test.afterEach(async () => {
  await Promise.all(apis.splice(0).map((api) => api.dispose()));
});

/** その人として窓口を呼ぶための入れ物を作り、ログインする */
async function apiFor(email: string): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL: E2E_BASE_URL, extraHTTPHeaders: { Origin: E2E_BASE_URL } });
  apis.push(api);
  expect((await api.post("/api/auth/login", { data: { email, password: PASSWORD } })).status()).toBe(200);
  return api;
}

/** 窓口を呼ぶ。ログインの期限(E2E では3秒)が切れていてもよいように、先にログインを延ばす */
async function call(api: APIRequestContext, method: "post" | "delete", path: string, data?: object) {
  expect((await api.post("/api/auth/refresh")).status()).toBe(204);
  const response = await api[method](path, { data });
  expect(response.ok(), `${method} ${path} → ${response.status()}`).toBe(true);
  return response;
}

/** 画面で登録し、窓口を呼ぶための入れ物も作る */
async function account(page: Page, displayName: string) {
  const { email } = await signedUp(page, { displayName });
  return { email, api: await apiFor(email) };
}

/** 窓口でオンラインのイベントを作る。publish: false なら下書き。ID を返す */
async function createEvent(api: APIRequestContext, title: string, publish = true): Promise<string> {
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

/** 主催者の画面の、タブ(名前と件数) */
const tab = (page: Page, label: string, count: number) => page.getByRole("tab", { name: new RegExp(`^${label}\\s*${count}$`) });

// E2E-30
test("主催するイベントが、タブに分かれて件数とともに出る", async ({ page }) => {
  const errors = collectErrors(page);
  const { api } = await account(page, "主催太郎");
  const draft = uniqueTitle("下書きのイベント");
  const published = uniqueTitle("公開中のイベント");
  const canceled = uniqueTitle("中止のイベント");
  await createEvent(api, draft, false);
  await createEvent(api, published);
  await call(api, "post", `/api/events/${await createEvent(api, canceled)}/cancel`);
  // 窓口で作ったので、画面を読み直す
  await page.reload();

  // 見出しの「主催」から開く。最初は「公開中」
  await page.getByRole("link", { name: "主催" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "主催するイベント" })).toBeVisible();
  await expect(tab(page, "公開中", 1)).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "下書き", 1)).toBeVisible();
  await expect(tab(page, "中止", 1)).toBeVisible();
  await expect(tab(page, "終了", 0)).toBeVisible();
  await expect(page.getByRole("link", { name: published })).toBeVisible();

  for (const [label, title] of [
    ["下書き", draft],
    ["中止", canceled],
  ] as const) {
    await tab(page, label, 1).click();
    await expect(page.getByRole("link", { name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: published })).toHaveCount(0);
  }
  await tab(page, "終了", 0).click();
  await expect(page.getByText("このタブのイベントはありません")).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-31
test("参加者と数字が出て、CSV を書き出せる。=1+1 という表示名は式として動かない", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const { api } = await account(page, "主催次郎");
  const title = uniqueTitle("参加者の確かめ");
  const id = await createEvent(api, title);

  // 表示名が =1+1 の人が申し込み、もう1人は申し込んでからキャンセルする
  const formula = await account(await newPage(browser), "=1+1");
  await call(formula.api, "post", `/api/events/${id}/registration`);
  const canceler = await account(await newPage(browser), "取消花子");
  await call(canceler.api, "post", `/api/events/${id}/registration`);
  await call(canceler.api, "delete", `/api/events/${id}/registration`);

  await page.goto("/me/events");
  const card = page.locator("article").filter({ has: page.getByRole("link", { name: title }) });
  await card.getByRole("link", { name: "参加者と数字" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  // AC-5-4：数字(申込 1人、キャンセル 1人、定員 10 に 1人で 10%)と、グラフの表
  const numbers = page.getByRole("region", { name: "数字" });
  await expect(numbers).toContainText("申込1人");
  await expect(numbers).toContainText("キャンセル1人");
  await expect(numbers).toContainText("席の埋まり10%");
  await page.getByText("表で見る").first().click();
  // 2人とも今日申し込んだので、表の最後の日(今日)が 2
  await expect(page.getByRole("region", { name: "日ごとの申込数" }).getByRole("row").last().getByRole("cell").last()).toHaveText("2");

  // AC-5-2：表示名と日時。メールアドレスは出ない
  const participants = page.getByRole("region", { name: /参加者/ });
  await expect(participants.getByRole("heading", { name: "参加者（1人）" })).toBeVisible();
  await expect(participants.getByText("=1+1")).toBeVisible();
  await expect(participants.getByRole("heading", { name: "キャンセルした人（1人）" })).toBeVisible();
  await expect(participants.getByText("取消花子")).toBeVisible();
  for (const { email } of [formula, canceler]) await expect(page.getByText(email)).toHaveCount(0);

  // AC-5-3：CSV のファイル。先頭が BOM、=1+1 の先頭に '
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV で書き出す" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`participants-${id}.csv`);
  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString("utf8").split("\r\n");
  expect(lines[0]).toBe("表示名,状態,申し込んだ日時,キャンセルした日時");
  expect(lines[1]).toMatch(/^'=1\+1,申し込み中,\d{4}\/\d{2}\/\d{2} \d{2}:\d{2},$/);
  expect(lines[2]).toMatch(/^取消花子,キャンセル,\d{4}\/\d{2}\/\d{2} \d{2}:\d{2},\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
  expect(errors).toEqual([]);
});

// E2E-32
test("主催者でない人が「参加者と数字」の URL を開いても見られない", async ({ page, browser }) => {
  const organizer = await account(await newPage(browser), "主催三郎");
  const id = await createEvent(organizer.api, uniqueTitle("見せないイベント"));

  const { api } = await account(page, "参加四郎");
  await call(api, "post", `/api/events/${id}/registration`);
  await page.goto(`/me/events/${id}`);
  await expect(page.getByRole("alert")).toHaveText("この操作は主催者だけができます");
  await expect(page.getByRole("region", { name: /参加者/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "CSV で書き出す" })).toHaveCount(0);
});

// E2E-33
test("主催者の画面に、アクセシビリティの重大な違反がない", async ({ page, browser }) => {
  const { api } = await account(page, "主催五郎");
  const title = uniqueTitle("見やすさの確かめ");
  const id = await createEvent(api, title);
  const member = await account(await newPage(browser), "参加六郎");
  await call(member.api, "post", `/api/events/${id}/registration`);

  await page.goto("/me/events");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.goto(`/me/events/${id}`);
  await expect(page.getByText("参加六郎")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});
