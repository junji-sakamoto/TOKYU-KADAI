// 段階2：イベント(docs/テスト設計/06_E2E.md E2E-13〜18、受け入れ条件 AC-2-1〜AC-2-10)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。
// 開始の日時は、テストを流す日によって過去にならないよう、流した日から先の日付で作る
import { expect, test } from "@playwright/test";
import { confirm, createEvent, dayPattern, jstDate, seriousViolations, uniqueTitle } from "./support/events.ts";
import { collectErrors, logout, signedUp as signup } from "./support/helpers.ts";

// E2E-13
test("下書きで保存し、詳細で公開すると一覧に出る", async ({ page }) => {
  const errors = collectErrors(page);
  await signup(page, { displayName: "主催一郎" });
  const date = jstDate(3);
  const title = uniqueTitle("公開の確かめ");
  await createEvent(page, { title, start: `${date}T10:00`, end: `${date}T12:00`, tags: ["React"] });

  // 下書きの札が出ている。日時は入れたとおり、日本時間で出る(AC-2-3)
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(new RegExp(`${dayPattern(date)} 10:00〜12:00`))).toBeVisible();
  // React と入れたタグは react になる(AC-2-8)
  await expect(page.getByRole("link", { name: "#react" })).toBeVisible();

  await confirm(page, "公開する", "公開する");
  await expect(page.getByRole("status").filter({ hasText: "公開しました" })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-14
test("ほかの人には、下書きが見つからず、主催者のボタンも参加用の URL も出ない", async ({ page }) => {
  const { displayName } = await signup(page, { displayName: "主催二郎" });
  const date = jstDate(4);
  const draft = await createEvent(page, { title: uniqueTitle("下書き"), start: `${date}T10:00`, end: `${date}T12:00` });
  const onlineTitle = uniqueTitle("オンライン");
  const online = await createEvent(page, {
    title: onlineTitle,
    start: `${date}T13:00`,
    end: `${date}T15:00`,
    online: "https://meet.example.com/secret-room",
    publish: true,
  });
  // 主催者には URL が見える
  await expect(page.getByRole("link", { name: "https://meet.example.com/secret-room" })).toBeVisible();

  await logout(page, displayName);
  await signup(page, { displayName: "ほかの三郎" });

  // AC-2-2
  await page.goto(`/events/${draft}`);
  await expect(page.getByRole("heading", { level: 1, name: "イベントが見つかりません" })).toBeVisible();

  // AC-2-5、AC-2-9
  await page.goto(`/events/${online}`);
  await expect(page.getByRole("heading", { level: 1, name: onlineTitle })).toBeVisible();
  for (const name of ["直す", "中止する", "削除"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("参加用の URL は、申し込むと表示されます")).toBeVisible();
  await expect(page.getByText("secret-room")).toHaveCount(0);
});

// E2E-15
test("タイトルの HTML は文字のまま出る", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await signup(page, { displayName: "主催四郎" });
  const date = jstDate(5);
  const title = `<script>alert(1)</script> ${Date.now().toString(36)}`;
  await createEvent(page, { title, start: `${date}T10:00`, end: `${date}T12:00`, publish: true });
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(dialogs).toEqual([]);
});

// E2E-16
test("日をまたぐイベントは、終わりの日付も出る", async ({ page }) => {
  await signup(page, { displayName: "主催五郎" });
  const start = jstDate(6);
  const end = jstDate(7);
  await createEvent(page, { title: uniqueTitle("夜の勉強会"), start: `${start}T23:30`, end: `${end}T00:30` });
  await expect(page.getByText(new RegExp(`${dayPattern(start)} 23:30〜${dayPattern(end)} 0:30`))).toBeVisible();
});

// E2E-17
test("申し込みのないイベントは、中止・削除できる", async ({ page }) => {
  await signup(page, { displayName: "主催六郎" });
  const date = jstDate(8);
  await createEvent(page, { title: uniqueTitle("中止する"), start: `${date}T10:00`, end: `${date}T12:00`, publish: true });
  await confirm(page, "中止する", "中止する");
  await expect(page.getByRole("status").filter({ hasText: "中止しました" })).toBeVisible();
  await expect(page.getByText("中止", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "中止する", exact: true })).toHaveCount(0);

  const removed = await createEvent(page, { title: uniqueTitle("削除する"), start: `${date}T13:00`, end: `${date}T15:00`, publish: true });
  await confirm(page, "削除", "削除する");
  await expect(page.getByRole("status").filter({ hasText: "削除しました" })).toBeVisible();
  await page.goto(`/events/${removed}`);
  await expect(page.getByRole("heading", { level: 1, name: "イベントが見つかりません" })).toBeVisible();
});

// E2E-18
test("イベントの画面に、アクセシビリティの重大な違反がない", async ({ page }) => {
  await signup(page, { displayName: "主催七郎" });
  const date = jstDate(9);
  const title = uniqueTitle("見やすさ");
  await createEvent(page, { title, start: `${date}T10:00`, end: `${date}T12:00`, publish: true });
  expect(await seriousViolations(page)).toEqual([]);

  await page.goto("/events/new");
  await expect(page.getByRole("heading", { level: 1, name: "イベントを作る" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.goto("/");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});
