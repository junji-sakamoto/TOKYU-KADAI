import { expect, type Page } from "@playwright/test";
import { E2E_INVITE_CODE } from "./constants.ts";

/**
 * ブラウザのコンソールのエラーと、画面の中で起きた思いがけないエラーを集める。
 * ログインしていないときの GET /api/auth/me の 401 は、「ログインしていない」と知るための決まった返事なので数えない
 * (機能定義書 01 4.7)。ブラウザは 4xx の返事を、コンソールにエラーとして書くため
 */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.location().url.endsWith("/api/auth/me") && message.text().includes("401")) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** ログインの画面が出ていること */
export async function expectLoginPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "ログイン" })).toBeVisible();
  await expect(page.getByText("画面を表示できませんでした")).toHaveCount(0);
}

/** テストごとに違うメールアドレス(テストどうしが影響しないように) */
export function uniqueEmail(): string {
  return `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export const PASSWORD = "abc12345";

/** S-2 で新規登録する。終わると S-3 が開いている */
export async function signup(
  page: Page,
  options: { email?: string; displayName?: string; inviteCode?: string } = {},
): Promise<{ email: string; displayName: string }> {
  const email = options.email ?? uniqueEmail();
  const displayName = options.displayName ?? "テスト太郎";
  await page.goto("/signup");
  await page.getByLabel("招待コード").fill(options.inviteCode ?? E2E_INVITE_CODE);
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("表示名").fill(displayName);
  await page.getByLabel(/^パスワード\s*必須$/).fill(PASSWORD);
  await page.getByLabel("パスワード（確認）").fill(PASSWORD);
  await page.getByRole("button", { name: "登録する" }).click();
  return { email, displayName };
}

/** S-1 でログインする */
export async function login(page: Page, email: string): Promise<void> {
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill(PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
}

/** 見出しの、自分の名前のメニューを開く */
export async function openUserMenu(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: displayName }).click();
}
