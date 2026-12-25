// 段階8：やり取り(docs/テスト設計/06_E2E.md E2E-46〜51、受け入れ条件 AC-8-1〜AC-8-11)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる
import { type Browser, expect, type Page, request, test } from "@playwright/test";
import { account, call, createEvent, disposeApis, newPage } from "./support/api.ts";
import { E2E_BASE_URL, E2E_INVITE_CODE, E2E_OPERATOR_EMAIL } from "./support/constants.ts";
import { moveEventBack } from "./support/database.ts";
import { confirm, seriousViolations, uniqueTitle } from "./support/events.ts";
import { collectErrors, loggedIn, openUserMenu, PASSWORD } from "./support/helpers.ts";

test.afterEach(disposeApis);

const OPERATOR_NAME = "運営四郎";
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

/** 運営者としてログインした画面を開く。登録は、初めの1回だけ(2回目からは断られるので、ログインだけする) */
async function operatorPage(browser: Browser): Promise<Page> {
  const api = await request.newContext({ baseURL: E2E_BASE_URL, extraHTTPHeaders: { Origin: E2E_BASE_URL } });
  await api.post("/api/auth/register", {
    data: { inviteCode: E2E_INVITE_CODE, email: E2E_OPERATOR_EMAIL, displayName: OPERATOR_NAME, password: PASSWORD },
  });
  await api.dispose();
  const page = await newPage(browser);
  await page.goto("/login");
  await loggedIn(page, E2E_OPERATOR_EMAIL, OPERATOR_NAME);
  return page;
}

/** 主催者(窓口)、公開中のイベント、申し込み中の参加者(画面) */
async function eventWithParticipant(page: Page, browser: Browser, label: string) {
  const organizerPage = await newPage(browser);
  const organizer = await account(organizerPage, "やり取り花子");
  const title = uniqueTitle(label);
  const id = await createEvent(organizer.api, title);
  const participant = await account(page, "やり取り次郎");
  await call(participant.api, "post", `/api/events/${id}/registration`);
  return { id, title, organizer, organizerPage, participant };
}

// E2E-46(AC-8-1、AC-8-3)
test("質問すると主催者に、答えると質問した人に、開いたままの画面で通知が届く", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const { id, title, organizerPage } = await eventWithParticipant(page, browser, "質問の確かめ");
  await organizerPage.goto("/");
  await expect(organizerPage.getByRole("link", { name: "通知（未読 1 件）" })).toBeVisible();

  await page.goto(`/events/${id}`);
  await page.getByRole("button", { name: "主催者に質問する" }).click();
  await page.getByRole("textbox", { name: /^主催者に質問する/ }).fill("駐車場はありますか？");
  await page.getByRole("button", { name: "質問する", exact: true }).click();
  await expect(toast(page, "質問を送りました")).toBeVisible();
  await expect(page.getByRole("heading", { name: "質問（1件）" })).toBeVisible();
  await expect(page.getByRole("button", { name: "消す", exact: true })).toBeVisible();

  // 主催者は、通知から質問の欄へ移って答える
  await organizerPage.getByRole("link", { name: "通知（未読 2 件）" }).click();
  await organizerPage.getByRole("main").getByRole("link", { name: new RegExp(`『${title}』に質問`) }).click();
  await expect(organizerPage).toHaveURL(new RegExp(`/events/${id}#questions$`));
  await organizerPage.getByRole("button", { name: "答える", exact: true }).click();
  await organizerPage.getByRole("textbox", { name: /^答え/ }).fill("ありません。電車でお越しください。");
  await organizerPage.getByRole("button", { name: "保存する" }).click();
  await expect(toast(organizerPage, "答えを保存しました")).toBeVisible();

  // 質問した人の画面は読み直さなくても、答えが出て、「消す」がなくなる
  await expect(page.getByText("ありません。電車でお越しください。")).toBeVisible();
  await expect(page.getByRole("button", { name: "消す", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

// E2E-47(AC-8-4、AC-8-5)
test("お知らせを送ると、申し込み中の人に届く。申し込んでいない人には欄が出ない", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const { id, organizerPage } = await eventWithParticipant(page, browser, "お知らせの確かめ");
  await page.goto(`/events/${id}`);
  await expect(page.getByText("まだお知らせはありません")).toBeVisible();

  await organizerPage.goto(`/events/${id}`);
  await organizerPage.getByRole("link", { name: "お知らせを送る" }).click();
  await organizerPage.getByRole("textbox", { name: /^題/ }).fill("持ち物");
  await organizerPage.getByRole("textbox", { name: /^本文/ }).fill("PC と充電器を\nお持ちください。");
  await confirm(organizerPage, "送る", "送る");
  await expect(toast(organizerPage, "お知らせを送りました（1人）")).toBeVisible();
  await expect(organizerPage.getByText("送った人数：1人")).toBeVisible();

  await expect(page.getByText("PC と充電器を")).toBeVisible();
  await expect(page.getByRole("link", { name: "通知（未読 2 件）" })).toBeVisible();

  const outsider = await newPage(browser);
  await account(outsider, "やり取り三郎");
  await outsider.goto(`/events/${id}`);
  await expect(outsider.getByRole("heading", { name: "質問（0件）" })).toBeVisible();
  await expect(outsider.getByRole("heading", { name: "お知らせ", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

// E2E-48(AC-8-6〜AC-8-8)
test("問い合わせに運営者が返信し、完了にすると、返信できなくなる", async ({ page, browser }) => {
  const errors = collectErrors(page);
  await account(page, "やり取り次郎");
  const subject = uniqueTitle("表示されない");
  await page.goto("/inquiries");
  await page.getByRole("button", { name: "＋ 新しく問い合わせる" }).click();
  await page.getByLabel(/^種類/).selectOption({ label: "不具合" });
  await page.getByRole("textbox", { name: /^題/ }).fill(subject);
  await page.getByRole("textbox", { name: /^本文/ }).fill("カレンダーが真っ白になります。");
  await page.getByRole("button", { name: "送る", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: subject })).toBeVisible();
  const url = page.url();
  // 運営者でない人には、運営者の画面があることも見せない
  await page.goto("/operator/inquiries");
  await expect(page.getByText(/見つかりません/)).toBeVisible();
  await page.goto("/inquiries");

  const operator = await operatorPage(browser);
  await openUserMenu(operator, OPERATOR_NAME);
  await operator.getByRole("menuitem", { name: /^運営/ }).click();
  await operator.getByRole("link", { name: new RegExp(subject) }).click();
  await operator.getByRole("button", { name: "運営として返信する" }).click();
  await operator.getByRole("textbox", { name: /^運営として返信する/ }).fill("直しました。");
  await operator.getByRole("button", { name: "返信する", exact: true }).click();
  await expect(toast(operator, "返信しました")).toBeVisible();
  await expect(operator.getByRole("combobox")).toHaveValue("IN_PROGRESS");

  // 本人の一覧は、開いたままで「新しい返信」の札が付く
  await expect(page.getByText("新しい返信")).toBeVisible();
  await page.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(page.getByText("直しました。")).toBeVisible();
  await expect(page.getByText(OPERATOR_NAME)).toHaveCount(0);

  await operator.getByRole("combobox").selectOption("CLOSED");
  await operator.getByRole("dialog").getByRole("button", { name: "完了にする" }).click();
  await expect(operator.getByText(/この問い合わせは完了しています/)).toBeVisible();
  await page.goto(url);
  await expect(page.getByText(/この問い合わせは完了しています/)).toBeVisible();
  await expect(page.getByRole("button", { name: "返信する" })).toHaveCount(0);
  await page.goto("/inquiries");
  await expect(page.getByRole("link", { name: new RegExp(subject) })).toBeVisible();
  await expect(page.getByText("新しい返信")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// E2E-49(AC-8-9、AC-8-10)
test("終わったイベントのアンケートを1回送ると、主催者の画面に名前なしで出る", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const { id, title, organizerPage } = await eventWithParticipant(page, browser, "アンケートの確かめ");
  await page.goto(`/events/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: "アンケートに答える" })).toHaveCount(0);
  moveEventBack(id, 5);

  await page.goto("/me/registrations?tab=past");
  await page.getByRole("link", { name: "アンケートに答える" }).click();
  await page.getByRole("radio", { name: "星 4（5段階）" }).check({ force: true });
  await page.getByRole("textbox", { name: /^感想/ }).fill("手を動かせて楽しかったです。");
  await confirm(page, "送る", "送る");
  await expect(toast(page, "アンケートを送りました")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/events/${id}$`));
  await expect(page.getByRole("link", { name: "アンケートに答える" })).toHaveCount(0);

  await organizerPage.goto(`/me/events/${id}`);
  const section = organizerPage.getByRole("region", { name: "アンケート" });
  await expect(section.getByText("4.0")).toBeVisible();
  await expect(section.getByText("手を動かせて楽しかったです。")).toBeVisible();
  await expect(section).not.toContainText("やり取り次郎");
  expect(errors).toEqual([]);
});

// E2E-50(AC-8-11)、E2E-51(AC-9-3、要件定義書 2.2)
test("やり取りの画面は、<script> を文字のまま出し、見やすさの重大な違反がなく、375px でもはみ出さない", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  const operator = await operatorPage(browser);
  let dialogs = 0;
  const { id, organizer, organizerPage, participant } = await eventWithParticipant(page, browser, "文字の確かめ");
  for (const p of [page, organizerPage, operator]) p.on("dialog", (d) => { dialogs += 1; void d.dismiss(); });
  // 区切りのない長い文字も入れて、折り返すことを確かめる
  const SCRIPT = `<script>alert(1)</script>${"a".repeat(60)}`;
  await call(participant.api, "post", `/api/events/${id}/questions`, { body: SCRIPT });
  await call(organizer.api, "post", `/api/events/${id}/announcements`, { title: SCRIPT, body: SCRIPT });
  const inquiry = String((await (await call(participant.api, "post", "/api/inquiries", { category: "OTHER", subject: SCRIPT, body: SCRIPT })).json()).id);
  await call(participant.api, "post", `/api/inquiries/${inquiry}/replies`, { body: SCRIPT });

  const inspect = async (p: Page, path: string, before?: () => Promise<void>, scripts = true) => {
    await p.goto(path);
    if (scripts) await expect(p.getByText("<script>alert(1)</script>").first(), path).toBeVisible();
    else await expect(p.getByRole("heading", { level: 1 }), path).toBeVisible();
    await before?.();
    expect(await seriousViolations(p), path).toEqual([]);
    await p.setViewportSize({ width: 375, height: 800 });
    // グラフは、幅が変わったことに気づいてから描き直すので、落ち着くまで少し待つ
    await expect
      .poll(() => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: path, timeout: 2_000 })
      .toBeLessThanOrEqual(0);
    await p.setViewportSize({ width: 1280, height: 800 });
  };
  await inspect(page, `/events/${id}`, () => page.getByRole("button", { name: "主催者に質問する" }).click());
  await inspect(organizerPage, `/events/${id}`, () => organizerPage.getByRole("button", { name: "答える", exact: true }).click());
  await inspect(organizerPage, `/events/${id}/announcements/new`, undefined, false);
  await inspect(page, "/inquiries", () => page.getByRole("button", { name: "＋ 新しく問い合わせる" }).click());
  await inspect(page, `/inquiries/${inquiry}`, () => page.getByRole("button", { name: "返信する" }).click());
  await inspect(operator, "/operator/inquiries");
  await inspect(operator, `/inquiries/${inquiry}`);

  moveEventBack(id, 5);
  await inspect(page, `/events/${id}/feedback`, undefined, false);
  await call(participant.api, "post", `/api/events/${id}/feedback`, { rating: 1, comment: SCRIPT });
  await inspect(organizerPage, `/me/events/${id}`);
  expect(dialogs).toBe(0);
  expect(errors).toEqual([]);
});
