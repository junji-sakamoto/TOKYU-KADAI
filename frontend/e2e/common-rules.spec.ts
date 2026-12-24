// すべての画面に共通するルール(画面設計 4章。docs/テスト設計/06_E2E.md E2E-42〜45)。
// jsdom では本物どおりに動かない、ブラウザの履歴、<dialog> の Esc、キーボードの選び方、はみ出しを確かめる
import { expect, test } from "@playwright/test";
import { createEvent, jstDate, uniqueTitle } from "./support/events.ts";
import { collectErrors, signedUp } from "./support/helpers.ts";

// E2E-42
test("書きかけで「← 戻る」やブラウザの戻るを押すと確かめ、「移る」で前の画面に戻る", async ({ page }) => {
  const errors = collectErrors(page);
  await signedUp(page, { displayName: "書きかけ花子" });
  const title = page.getByRole("textbox", { name: /^タイトル/ });
  const dialog = page.getByRole("dialog", { name: "書きかけの確認" });

  for (const leave of [
    () => page.getByRole("button", { name: "← 戻る" }).click(),
    () => page.evaluate(() => window.history.back()),
  ]) {
    await page.getByRole("link", { name: "＋ イベントを作る" }).click();
    await title.fill("書きかけのイベント");

    // 「やめる」なら残り、書いた内容も消えない
    await leave();
    await dialog.getByRole("button", { name: "やめる" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/events\/new$/);
    await expect(title).toHaveValue("書きかけのイベント");

    await leave();
    await dialog.getByRole("button", { name: "移る" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(title).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

// E2E-43
test("確認の枠は Esc で閉じ、実行されず、押したボタンに選択が戻る", async ({ page }) => {
  await signedUp(page, { displayName: "確認次郎" });
  const title = uniqueTitle("Esc の確かめ");
  await createEvent(page, { title, start: `${jstDate(3)}T10:00`, end: `${jstDate(3)}T12:00` });
  const remove = page.getByRole("button", { name: "削除", exact: true });
  const dialog = page.getByRole("dialog", { name: "削除の確認" });

  await remove.click();
  await expect(dialog.getByRole("button", { name: "やめる" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

// E2E-44(方針 2.4 TT-01)
test("ボタンの説明は、キーボードで選ぶと出て、Esc で消える。選んだままでは出し直さない", async ({ page }) => {
  const { displayName } = await signedUp(page, { displayName: "説明三郎" });
  await page.goto("/");
  const header = page.getByRole("banner");
  const targets = [
    header.getByRole("link", { name: "＋ イベントを作る" }),
    header.getByRole("link", { name: "通知", exact: true }),
    header.getByRole("button", { name: displayName }),
  ];
  await expect(targets[0]).toBeVisible();
  // 「＋ イベントを作る」のひとつ前(主催)から始める
  await header.getByRole("link", { name: "主催", exact: true }).focus();
  const tooltip = page.getByRole("tooltip");

  for (const target of targets) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(tooltip).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(tooltip).toHaveCount(0);
    await expect(target).toBeFocused();
  }
});

// E2E-45(方針 2.4 TT-02)
test("幅 375px でも、ボタンの説明が画面の端から 8px 内側に収まる", async ({ page }) => {
  await signedUp(page, { displayName: "細幅四郎" });
  await page.setViewportSize({ width: 375, height: 700 });
  const nav = page.getByRole("navigation", { name: "メイン（スマートフォン）" });
  const tooltip = page.getByRole("tooltip");

  for (const target of [
    nav.getByRole("link", { name: "探す" }),
    nav.getByRole("link", { name: "通知" }),
    page.getByRole("link", { name: "イベントを作る", exact: true }),
  ]) {
    await target.hover();
    await expect(tooltip).toHaveCount(1);
    const box = (await tooltip.boundingBox())!;
    // 小数の計算の誤差を許す
    expect(box.x).toBeGreaterThanOrEqual(7.5);
    expect(box.x + box.width).toBeLessThanOrEqual(367.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.mouse.move(180, 5);
    await expect(tooltip).toHaveCount(0);
  }
});
