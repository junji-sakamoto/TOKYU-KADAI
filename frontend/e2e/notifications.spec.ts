// 段階6：通知(docs/テスト設計/06_E2E.md E2E-34〜36、受け入れ条件 AC-6-1〜AC-6-3、AC-6-6)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。
// 受け取る人の画面は開いたままにし、ほかの人の操作は窓口で行う(e2e/support/api.ts)。
// 再読み込みをしないで、ベルの数が変わることを確かめる。
// 表示名は「主催」「参加」で始めない(イベントの一覧に出た名前が、見出しの「主催」「参加予定」と見分けにくくなるため)
import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { account, call, createEvent, disposeApis, newPage } from "./support/api.ts";
import { uniqueTitle } from "./support/events.ts";
import { collectErrors } from "./support/helpers.ts";

test.afterEach(disposeApis);

/** 見出しのベル。未読があれば「通知（未読 n 件）」 */
const bell = (page: Page, unread: number) =>
  page.getByRole("link", { name: unread > 0 ? `通知（未読 ${unread} 件）` : "通知", exact: true });

// E2E-34(AC-6-1、AC-6-2)
test("申し込みがあると、開いたままの主催者の画面に通知が届き、一覧を開くと既読になる", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const organizer = await account(page, "通知花子");
  const title = uniqueTitle("通知の確かめ");
  const id = await createEvent(organizer.api, title);
  await page.goto("/");
  await expect(bell(page, 0)).toBeVisible();

  // 別の画面の参加者が申し込む(主催者の画面は読み直さない)
  const participant = await account(await newPage(browser), "通知次郎");
  await call(participant.api, "post", `/api/events/${id}/registration`);

  await expect(bell(page, 1)).toBeVisible();
  await expect(page.getByText(`通知次郎さんが『${title}』に申し込みました`).first()).toBeVisible();

  await bell(page, 1).click();
  await expect(page.getByRole("heading", { level: 1, name: "通知" })).toBeVisible();
  const item = page.getByRole("link", { name: new RegExp(`通知次郎さんが『${title}』に申し込みました`) });
  await expect(item).toContainText("未読");
  // 少し見せてから既読にし、ベルの数が消える
  await expect(bell(page, 0)).toBeVisible({ timeout: 5000 });
  await page.reload();
  await expect(item).toBeVisible();
  await expect(item).not.toContainText("未読");
  expect(errors).toEqual([]);
});

// E2E-35(AC-6-3)
test("主催者がイベントを中止すると、開いたままの参加者の画面に通知が届く", async ({ page, browser }) => {
  const errors = collectErrors(page);
  const organizer = await account(await newPage(browser), "通知花子");
  const title = uniqueTitle("中止の確かめ");
  const id = await createEvent(organizer.api, title);
  const participant = await account(page, "通知次郎");
  await call(participant.api, "post", `/api/events/${id}/registration`);
  await page.goto("/");
  // 申し込んだときの「参加の確定」が1件
  await expect(bell(page, 1)).toBeVisible();

  await call(organizer.api, "post", `/api/events/${id}/cancel`);
  await expect(bell(page, 2)).toBeVisible();
  await expect(page.getByText(`『${title}』は中止になりました`).first()).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-36(AC-6-6)
// context.setOffline も開発者ツールの Offline も、すでにつながっている WebSocket を切らない(切れていたあいだの通知が
// そのまま届いてしまい、つなぎ直しを確かめられない)。そこで Socket.IO の通信(WebSocket と HTTP の両方)を
// テストの側で受け持ち、切っているあいだは新しい接続も断る。
// Socket.IO は、まず HTTP でつなぎ、すぐに WebSocket へ切り替える。切り替えの途中で WebSocket だけを切ると、
// 返事を待っている HTTP のほうに通知が届いてしまうので、切り替えが終わる(画面が "5" を送る)のを待ってから切る
test("通信が切れていたあいだの通知も、つなぎ直したあとにベルと一覧に出る", async ({ page, browser }) => {
  let cut = false;
  let upgraded = false;
  const sockets: WebSocketRoute[] = [];
  const SOCKET_IO = /\/socket\.io\//;
  await page.route(SOCKET_IO, (route) => (cut ? route.abort() : route.continue()));
  await page.routeWebSocket(SOCKET_IO, (ws) => {
    if (cut) return void ws.close();
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      if (message === "5") upgraded = true;
      server.send(message);
    });
    sockets.push(ws);
  });

  const organizer = await account(page, "通知花子");
  const title = uniqueTitle("つなぎ直しの確かめ");
  const id = await createEvent(organizer.api, title);
  await page.goto("/");
  await expect(bell(page, 0)).toBeVisible();
  await expect.poll(() => upgraded).toBe(true);

  // 通信を切り、そのあいだに申し込みがある
  cut = true;
  await Promise.all(sockets.map((ws) => ws.close()));
  const participant = await account(await newPage(browser), "通知次郎");
  await call(participant.api, "post", `/api/events/${id}/registration`);
  // 切れているあいだは届かない
  await page.waitForTimeout(2_000);
  await expect(bell(page, 0)).toBeVisible();

  // つなぎ直す(ログインの期限(E2E では15秒)が切れていれば、出し直してからつなぐ)
  cut = false;
  await expect(bell(page, 1)).toBeVisible({ timeout: 15_000 });
  await bell(page, 1).click();
  await expect(page.getByText(`通知次郎さんが『${title}』に申し込みました`)).toBeVisible();
});
