// 段階4：申し込み(docs/テスト設計/06_E2E.md E2E-26〜29、受け入れ条件 AC-4-1、AC-4-2、AC-4-4、AC-4-7)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。
// 主催者と参加者は、ログインの違う別の画面(browser.newContext)で動かす。イベントは、主催者が窓口(POST /api/events)で作る。
// 締め切りを過ぎたイベントと終わったイベントは画面から作れないので、窓口のテスト(03 窓口 RA-05、RA-09)で確かめる
import { type Browser, expect, type Page, test } from "@playwright/test";
import { E2E_BASE_URL } from "./support/constants.ts";
import { confirm, jstDate, seriousViolations, uniqueTitle } from "./support/events.ts";
import { collectErrors, signedUp } from "./support/helpers.ts";

const ONLINE_URL = "https://meet.example.com/registration-room";

/** ログインの違う、もう1つの画面を開く(設定は playwright.config.ts の use と同じにする) */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: E2E_BASE_URL, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  return context.newPage();
}

/** 主催者として登録し、窓口でオンラインのイベントを公開する。イベントの ID を返す */
async function organizerWithEvent(browser: Browser, title: string, capacity: number, days: number): Promise<{ page: Page; id: string }> {
  const page = await newPage(browser);
  await signedUp(page, { displayName: "主催者" });
  const startsAt = new Date(`${jstDate(days)}T01:00:00.000Z`);
  // ログインの期限(E2E では15秒)が切れないよう、登録の直後に作る
  const response = await page.request.post("/api/events", {
    headers: { Origin: E2E_BASE_URL },
    data: {
      title,
      description: "申し込みの確かめのためのイベントです。",
      categoryId: 1,
      tags: [],
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
      deadlineAt: null,
      format: "ONLINE",
      venue: null,
      onlineUrl: ONLINE_URL,
      capacity,
      publish: true,
    },
  });
  expect(response.status()).toBe(201);
  // 主催者の画面は、使うまで空のページに移しておく(段階6)。開いたままだと、申し込みの通知が届いたときに裏で一覧を読み直し、
  // ログインの期限(E2E では15秒)が切れていれば延ばす頼みを出す。その途中でテストが画面を移すと、頼みが切れて
  // 延ばすための鍵(1回しか使えない)だけが使われ、ログインが切れてしまうため
  await page.goto("about:blank");
  return { page, id: String((await response.json()).id) };
}

/**
 * 操作の結果のお知らせ。文が完全に同じものだけを探す(段階6から、申し込むとリアルタイムの通知
 * 「🔔 『…』の参加が確定しました」も出るので、その中の一部と見分けるため)
 */
const toast = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
const errorToast = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

// E2E-26
test("申し込むと席が減り、参加用の URL が見え、参加予定に出る。キャンセルすると戻り、もう一度申し込める", async ({ page, browser }) => {
  const title = uniqueTitle("申し込みの確かめ");
  const { id } = await organizerWithEvent(browser, title, 3, 3);
  const errors = collectErrors(page);
  await signedUp(page, { displayName: "参加一郎" });

  await page.goto(`/events/${id}`);
  await expect(page.getByText("3人（残り 3席）")).toBeVisible();
  await expect(page.getByText("参加用の URL は、申し込むと表示されます")).toBeVisible();

  // AC-4-1
  await confirm(page, "申し込む", "申し込む");
  await expect(toast(page, "参加が確定しました")).toBeVisible();
  await expect(page.getByText("3人（残り 2席）")).toBeVisible();
  await expect(page.getByRole("link", { name: ONLINE_URL })).toBeVisible();
  await expect(page.getByText("✓ 申し込み済みです")).toBeVisible();

  // AC-4-7：参加予定の「これから」に出る
  await page.goto("/me/registrations");
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // AC-4-2
  await page.goto(`/events/${id}`);
  await confirm(page, "キャンセルする", "キャンセルする");
  await expect(toast(page, "キャンセルしました")).toBeVisible();
  await expect(page.getByText("3人（残り 3席）")).toBeVisible();
  await expect(page.getByRole("link", { name: ONLINE_URL })).toHaveCount(0);
  await page.goto("/me/registrations");
  await expect(page.getByText("申し込んだイベントはありません")).toBeVisible();

  await page.goto(`/events/${id}`);
  await confirm(page, "申し込む", "申し込む");
  await expect(toast(page, "参加が確定しました")).toBeVisible();
  await expect(page.getByText("3人（残り 2席）")).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-27
test("2つのブラウザで残り1席を取り合うと、あとの人に「満席」と出る", async ({ page, browser }) => {
  const title = uniqueTitle("残り1席");
  const { id } = await organizerWithEvent(browser, title, 1, 4);
  const first = await newPage(browser);
  await signedUp(first, { displayName: "先の人" });
  await signedUp(page, { displayName: "あとの人" });

  // 2人とも、申し込む前の詳細を開いておく
  await first.goto(`/events/${id}`);
  await page.goto(`/events/${id}`);
  await expect(first.getByText("1人（残り 1席）")).toBeVisible();
  await expect(page.getByText("1人（残り 1席）")).toBeVisible();

  await confirm(first, "申し込む", "申し込む");
  await expect(toast(first, "参加が確定しました")).toBeVisible();

  // AC-4-4：あとの人の画面は古いまま。押すと断られ、読み直して満席になる
  await confirm(page, "申し込む", "申し込む");
  await expect(errorToast(page, "満席になったため申し込めませんでした")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("1人（残り 0席）")).toBeVisible();
  await expect(page.getByRole("button", { name: "申し込む", exact: true })).toBeDisabled();
  await expect(page.getByText("満席のため申し込めません", { exact: true })).toBeVisible();
  await expect(page.getByText("満席", { exact: true }).first()).toBeVisible();
});

// E2E-28
test("申し込んだイベントが中止になると、参加予定に「中止」と出る", async ({ page, browser }) => {
  const title = uniqueTitle("中止になる");
  const organizer = await organizerWithEvent(browser, title, 5, 5);
  await signedUp(page, { displayName: "参加二郎" });
  await page.goto(`/events/${organizer.id}`);
  await confirm(page, "申し込む", "申し込む");
  await expect(toast(page, "参加が確定しました")).toBeVisible();
  // 開いたままだと、中止の通知で裏の読み直しが始まり、ログインの期限を延ばす途中で画面を移すことがある(organizerWithEvent と同じ理由)
  await page.goto("about:blank");

  await organizer.page.goto(`/events/${organizer.id}`);
  await confirm(organizer.page, "中止する", "中止する");
  await expect(toast(organizer.page, "中止しました")).toBeVisible();

  await page.goto("/me/registrations");
  const card = page.getByRole("article").filter({ has: page.getByRole("link", { name: title }) });
  await expect(card.getByText("中止", { exact: true })).toBeVisible();
  await page.goto(`/events/${organizer.id}`);
  await expect(page.getByText("申し込んでいましたが、このイベントは中止になりました。")).toBeVisible();
});

// E2E-29
test("申し込みの画面に、アクセシビリティの重大な違反がない", async ({ page, browser }) => {
  const title = uniqueTitle("見やすさ 申し込み");
  const { id } = await organizerWithEvent(browser, title, 5, 6);
  await signedUp(page, { displayName: "参加三郎" });
  await page.goto(`/events/${id}`);
  await page.getByRole("button", { name: "申し込む", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole("dialog").getByRole("button", { name: "申し込む" }).click();
  await expect(toast(page, "参加が確定しました")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.goto("/me/registrations");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});
