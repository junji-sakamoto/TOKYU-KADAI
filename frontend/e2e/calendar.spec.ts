// 段階7：カレンダー(docs/テスト設計/06_E2E.md E2E-37〜41、受け入れ条件 AC-7-1〜AC-7-5)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。イベントと申し込みは窓口で作る。
// 「すべてのイベント」には、ほかのテストのイベントも並ぶ(1つのマスに3件までしか出ない)ので、
// ほかのテストが使わない、ずっと先の日付と、0時前後の時刻を使う
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { account, call, disposeApis, newPage } from "./support/api.ts";
import { jstDate, seriousViolations, uniqueTitle } from "./support/events.ts";
import { E2E_BASE_URL } from "./support/constants.ts";
import { collectErrors } from "./support/helpers.ts";

test.afterEach(disposeApis);

/** 日本時間の日時 "2027-01-10T00:00" を UTC の ISO にする */
const jstIso = (local: string) => new Date(`${local}:00+09:00`).toISOString();

/** 窓口で、日本時間の start〜end のオンラインのイベントを作る。ID を返す */
async function createAt(api: APIRequestContext, title: string, start: string, end: string, publish = true): Promise<string> {
  const response = await call(api, "post", "/api/events", {
    title,
    description: "カレンダーの確かめのためのイベントです。",
    categoryId: 1,
    tags: [],
    startsAt: jstIso(start),
    endsAt: jstIso(end),
    deadlineAt: null,
    format: "ONLINE",
    venue: null,
    onlineUrl: "https://meet.example.com/calendar-room",
    capacity: 10,
    publish,
  });
  return String((await response.json()).id);
}

/** 月の表示の、その日のマス(読み上げの名前が「2027年5月22日 …」) */
function dayCell(page: Page, date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return page.getByRole("cell", { name: new RegExp(`^${y}年${m}月${d}日(\\s|$)`) });
}
/** カレンダーのイベント(押せるボタン) */
const eventButton = (scope: Page | ReturnType<Page["getByRole"]>, text: string) =>
  scope.getByRole("button").filter({ hasText: text });

// E2E-37
test("月と週を切り替え、前・次・今日で移れる。イベントを押すと詳細が開く", async ({ page }) => {
  const errors = collectErrors(page);
  const { api } = await account(page, "暦太郎");
  const day = jstDate(150);
  const title = uniqueTitle("カレンダーの移動");
  const id = await createAt(api, title, `${day}T10:00`, `${day}T12:00`);
  await page.goto("/");

  // 見出しの「カレンダー」から開く。最初は今月の月の表示
  await page.getByRole("link", { name: "カレンダー", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "カレンダー" })).toBeVisible();
  const [y, m] = jstDate(0).split("-").map(Number);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${y}年${m}月`);

  // ボタンにマウスを当てると説明が出る。今日を表示しているので「今日」は押せないが、説明は出る(CR-012)
  const today = await page.getByRole("button", { name: "今日", exact: true }).boundingBox();
  await page.mouse.move(today!.x + today!.width / 2, today!.y + today!.height / 2);
  await expect(page.getByRole("tooltip")).toHaveText("今日を含む月に戻ります（いま表示しています）");
  await page.getByRole("button", { name: "前", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("前の月へ移ります");

  // 次・前・今日
  await page.getByRole("button", { name: "次", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(m === 12 ? `${y + 1}年1月` : `${y}年${m + 1}月`);
  await page.getByRole("button", { name: "前", exact: true }).click();
  await page.getByRole("button", { name: "前", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(m === 1 ? `${y - 1}年12月` : `${y}年${m - 1}月`);
  await page.getByRole("button", { name: "今日", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${y}年${m}月`);

  // ほかの月から今月に戻ったあとに「週」を押すと、今日の週が出る(CR-011)
  await page.getByRole("tab", { name: "週" }).click();
  await expect(page.locator(`[data-date="${jstDate(0)}"]`).first()).toBeVisible();

  // イベントの日を開き、週に切り替える。表示と日付は URL に残る
  await page.goto(`/calendar?date=${day}`);
  await expect(eventButton(dayCell(page, day), title)).toBeVisible();
  await page.getByRole("tab", { name: "週" }).click();
  await expect(page).toHaveURL(/view=week/);
  await expect(page.getByRole("tab", { name: "週" })).toHaveAttribute("aria-selected", "true");
  await expect(eventButton(page, title)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "週" })).toHaveAttribute("aria-selected", "true");
  await expect(eventButton(page, title)).toBeVisible();
  await page.getByRole("tab", { name: "月" }).click();
  await expect(page).not.toHaveURL(/view=week/);

  // イベントを押すと詳細
  await eventButton(dayCell(page, day), title).click();
  await expect(page).toHaveURL(new RegExp(`/events/${id}$`));
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-38
for (const timezoneId of ["Asia/Tokyo", "America/Los_Angeles"]) {
  test(`0時ちょうどに始まるものはその日に、日をまたぐものは両方の日に出る(パソコンの時間帯 ${timezoneId})`, async ({ page, browser }) => {
    const { api } = await account(page, "暦次郎");
    const day = jstDate(160);
    const next = jstDate(161);
    const midnight = uniqueTitle("0時に始まる");
    const overnight = uniqueTitle("日をまたぐ");
    await createAt(api, midnight, `${day}T00:00`, `${day}T01:00`);
    await createAt(api, overnight, `${day}T23:30`, `${next}T00:30`);

    // パソコンの時間帯を変えた画面で、同じ人としてログインして開く
    const context = await browser.newContext({ baseURL: E2E_BASE_URL, locale: "ja-JP", timezoneId });
    const other = await context.newPage();
    await other.context().addCookies(await page.context().cookies());
    const errors = collectErrors(other);
    await other.goto(`/calendar?date=${day}`);
    await expect(eventButton(dayCell(other, day), midnight)).toBeVisible();
    await expect(eventButton(dayCell(other, jstDate(159)), midnight)).toHaveCount(0);
    // 日をまたぐものは、2日分の幅の帯で描かれる(同じ週なら1本、週をまたげば2本)。帯がどの日のマスにかかるかで確かめる
    const bands = eventButton(other, overnight);
    await expect(bands.first()).toBeVisible();
    const boxes = await Promise.all((await bands.all()).map((band) => band.boundingBox()));
    const covers = async (date: string) => {
      const cell = await dayCell(other, date).boundingBox();
      if (!cell) return false;
      return boxes.some(
        (b) => b !== null && b.x < cell.x + cell.width - 2 && b.x + b.width > cell.x + 2 && b.y < cell.y + cell.height && b.y + b.height > cell.y,
      );
    };
    expect([await covers(jstDate(159)), await covers(day), await covers(next), await covers(jstDate(162))]).toEqual([false, true, true, false]);
    expect(errors).toEqual([]);
    await context.close();
  });
}

// E2E-39
test("自分の予定では、申し込んだものと主催するものが色と文字で分かれ、ほかのイベントは出ない", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const { api } = await account(page, "暦三郎");
  const host = await account(await newPage(browser), "暦の主催者");
  const day = jstDate(170);
  const registered = uniqueTitle("申し込んだ会");
  const organized = uniqueTitle("主催する会");
  const draft = uniqueTitle("下書きの会");
  const unrelated = uniqueTitle("関係ない会");
  const registeredId = await createAt(host.api, registered, `${day}T10:00`, `${day}T11:00`);
  await call(api, "post", `/api/events/${registeredId}/registration`);
  await createAt(host.api, unrelated, `${day}T12:00`, `${day}T13:00`);
  await createAt(api, organized, `${day}T14:00`, `${day}T15:00`);
  await createAt(api, draft, `${day}T16:00`, `${day}T17:00`, false);

  await page.goto(`/calendar?date=${day}`);
  await page.getByRole("button", { name: "自分の予定" }).click();
  await expect(page).toHaveURL(/scope=mine/);
  await expect(page.getByText("✓ 申し込み済み")).toBeVisible();
  await expect(page.getByText("★ 主催", { exact: true })).toBeVisible();
  const cell = dayCell(page, day);
  await expect(eventButton(cell, `✓ ${registered}`)).toBeVisible();
  await expect(eventButton(cell, `★主催 ${organized}`)).toBeVisible();
  await expect(eventButton(cell, `★主催 【下書き】${draft}`)).toBeVisible();
  await expect(eventButton(cell, unrelated)).toHaveCount(0);
  // 色も違う
  const color = (text: string) =>
    eventButton(cell, text).evaluate((el) => getComputedStyle(el).getPropertyValue("--fc-event-color") || getComputedStyle(el).backgroundColor);
  expect(await color(registered)).not.toBe(await color(organized));
  expect(errors).toEqual([]);
});

// E2E-40
test("スマートフォンの幅では、週の表示が日ごとの一覧になる", async ({ page }) => {
  const errors = collectErrors(page);
  const { api } = await account(page, "暦四郎");
  const day = jstDate(180);
  const title = uniqueTitle("スマホの一覧");
  await createAt(api, title, `${day}T10:00`, `${day}T12:00`);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`/calendar?date=${day}&view=week`);
  await expect(page.getByRole("tab", { name: "週" })).toHaveAttribute("aria-selected", "true");
  await expect(eventButton(page, title)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

// E2E-41
test("カレンダーの画面に、アクセシビリティの重大な違反がない", async ({ page }) => {
  const { api } = await account(page, "暦五郎");
  const day = jstDate(190);
  await createAt(api, uniqueTitle("見やすさの確かめ"), `${day}T10:00`, `${day}T12:00`);
  for (const path of [`/calendar?date=${day}`, `/calendar?date=${day}&scope=mine&view=week`]) {
    await page.goto(path);
    await expect(eventButton(page, "見やすさの確かめ")).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  }
});
