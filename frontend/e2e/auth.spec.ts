// 段階1：新規登録とログイン(docs/テスト設計/06_E2E.md E2E-06〜12、受け入れ条件 AC-1-1〜AC-1-8)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { E2E_ACCESS_TOKEN_TTL_SECONDS } from "./support/constants.ts";
import { collectErrors, expectLoginPage, login, openUserMenu, signup } from "./support/helpers.ts";

/** アクセシビリティの重大な違反 */
async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help}`);
}

/** 見出しのメニューから、自分のプロフィール(S-11)を開く */
async function openMyProfile(page: Page, displayName: string): Promise<void> {
  await openUserMenu(page, displayName);
  await page.getByRole("menuitem", { name: "プロフィール" }).click();
  await expect(page).toHaveURL(/\/users\/\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
}

// E2E-06
test("新規登録すると、そのまま S-3 が開き、見出しに表示名が出る", async ({ page }) => {
  const errors = collectErrors(page);
  const { displayName } = await signup(page, { displayName: "登録花子" });
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: displayName })).toBeVisible();
  expect(errors).toEqual([]);
});

// E2E-07
test("違う招待コードでは登録できない", async ({ page }) => {
  await signup(page, { inviteCode: "wrong-code" });
  await expect(page.getByText("招待コードが違います")).toBeVisible();
  await expect(page.getByLabel("招待コード")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/signup$/);
});

// E2E-08
test("ログアウトしたあと「戻る」を押しても中が見えず、ログインし直せる", async ({ page }) => {
  const { email, displayName } = await signup(page, { displayName: "戻る次郎" });
  await openMyProfile(page, displayName);

  await openUserMenu(page, displayName);
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await expectLoginPage(page);

  await page.goBack();
  await expectLoginPage(page);
  await expect(page.getByText(displayName)).toHaveCount(0);

  await login(page, email);
  await expect(page.getByRole("button", { name: displayName })).toBeVisible();
});

// E2E-09
test("ログインしていなければ S-1 に移り、ログインすると開こうとしていた画面が開く", async ({ page }) => {
  const { email, displayName } = await signup(page, { displayName: "移動三郎" });
  await openUserMenu(page, displayName);
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await expectLoginPage(page);

  await page.goto("/events/1");
  await expectLoginPage(page);
  await login(page, email);
  // ID が 1 のイベントはないので、画面は「イベントが見つかりません」でよい(ここで確かめるのは、元の URL に戻ること)
  await expect(page).toHaveURL(/\/events\/1$/);
});

// E2E-10
test("アクセストークンの期限が切れても、操作を続けるとログインが続く", async ({ page }) => {
  const { displayName } = await signup(page, { displayName: "期限四郎" });
  await expect(page.getByRole("button", { name: displayName })).toBeVisible();

  // 期限(E2E では数秒)が過ぎるまで待つ
  await page.waitForTimeout((E2E_ACCESS_TOKEN_TTL_SECONDS + 1) * 1000);

  const refreshed = page.waitForResponse((r) => r.url().endsWith("/api/auth/refresh") && r.status() === 204);
  await openMyProfile(page, displayName);
  await refreshed;
  await expect(page).not.toHaveURL(/\/login$/);
});

// E2E-11
test("プロフィールを直すと、見出しとプロフィールに出て、読み込み直しても同じ", async ({ page }) => {
  const { displayName } = await signup(page, { displayName: "編集五郎" });
  await openMyProfile(page, displayName);
  await page.getByRole("link", { name: "編集" }).click();

  await page.getByLabel("表示名").fill("編集後の名前");
  await page.getByLabel("自己紹介").fill("週末に勉強会を開いています");
  await page.getByRole("button", { name: "保存する" }).click();

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "編集後の名前" })).toBeVisible();
    await expect(page.getByText("週末に勉強会を開いています")).toBeVisible();
    await expect(page.getByRole("button", { name: "編集後の名前" })).toBeVisible();
  }
});

// E2E-12
test("新規登録とプロフィールの画面に、アクセシビリティの重大な違反がない", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { level: 1, name: "新規登録" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  const { displayName } = await signup(page, { displayName: "見やすさ六郎" });
  await openMyProfile(page, displayName);
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole("link", { name: "編集" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "プロフィールの編集" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});
