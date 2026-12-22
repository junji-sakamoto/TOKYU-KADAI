// 段階0：通しで動く(docs/テスト設計/06_E2E.md E2E-01〜05)。
// サーバーが配る、本物の形(VITE_API_MODE=real)の画面を開く。ログインしていないので、ログインの画面に移る
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { collectErrors, expectLoginPage, signedUp } from "./support/helpers.ts";

// E2E-01
test("サーバーが配る画面が開く", async ({ page }) => {
  const errors = collectErrors(page);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expectLoginPage(page);
  await expect(page).toHaveTitle("ログイン | イベント予約管理");
  // 本物の形なので、ダミーの見本は出ない
  await expect(page.getByText("試作のデモ用アカウント")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// E2E-02
test("画面の中の URL を直接開いても、画面が開く", async ({ page }) => {
  const response = await page.goto("/events/1");
  // サーバーの 404 ではなく、画面(index.html)が返る
  expect(response?.status()).toBe(200);
  await expectLoginPage(page);
});

// E2E-03(段階2、段階4、段階5、段階6で書き換え：通知が本物になったので、まだ作っていない問い合わせ(段階8)で確かめる。
// カレンダー(段階7)は、まだ作っていない窓口を呼ぶとお知らせをくり返し出すので使わない。段階7で本物にするときに直す)
test("ログインしたあと、まだ作っていない機能(問い合わせ)を開いても、画面は止まらない", async ({ page }) => {
  const errors = collectErrors(page);
  await signedUp(page);
  await page.goto("/inquiries");
  await expect(page.getByText("この機能はまだ作っていません").first()).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-04
test("アクセシビリティの重大な違反がない", async ({ page }) => {
  await page.goto("/");
  await expectLoginPage(page);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  // 失敗したときに、どの決まりに反したかが分かるよう、id と説明を出す
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

// E2E-05
for (const width of [375, 1280]) {
  test(`幅 ${width}px でも横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expectLoginPage(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
