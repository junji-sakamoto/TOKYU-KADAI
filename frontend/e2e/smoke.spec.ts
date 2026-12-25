// 段階0：通しで動く(docs/テスト設計/06_E2E.md E2E-01〜05)。
// サーバーが配る、画面を開く。ログインしていないので、ログインの画面に移る
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { collectErrors, expectLoginPage } from "./support/helpers.ts";

// E2E-01
test("サーバーが配る画面が開く", async ({ page }) => {
  const errors = collectErrors(page);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expectLoginPage(page);
  await expect(page).toHaveTitle("ログイン | イベント予約管理");
  expect(errors).toEqual([]);
});

// E2E-02
test("画面の中の URL を直接開いても、画面が開く", async ({ page }) => {
  const response = await page.goto("/events/1");
  // サーバーの 404 ではなく、画面(index.html)が返る
  expect(response?.status()).toBe(200);
  await expectLoginPage(page);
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
