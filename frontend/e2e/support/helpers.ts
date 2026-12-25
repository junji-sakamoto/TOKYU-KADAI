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
    // 窓口の 401 は数えない。ログインする前の /api/auth/me と、ログインの期限(E2E では15秒)が切れたときに返り、
    // 画面は自動で期限を延ばして(/api/auth/refresh)読み直す。延ばせなければログインの画面に移るので、テストの確かめで気づける
    if (message.location().url.includes("/api/") && message.text().includes("401")) return;
    // リアルタイム通信の 400 も数えない。期限が切れたトークンでつなごうとして断られると、接続を閉じる知らせと、
    // 返事を待っていた頼みが行き違い、もうない接続への頼みとして 400 が返ることがある。画面はトークンを出し直して、
    // つなぎ直す。つながらなければ、通知のテスト(E2E-34〜36、46、47)で気づける
    if (message.location().url.includes("/socket.io/") && message.text().includes("400")) return;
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

/**
 * 新規登録し、ログインが済む(見出しに表示名が出る)まで待つ。
 * 待たずに次の画面へ移ると、ログインの画面に戻されたり、時間切れで落ちたりする(段階2の進み具合の報告 4章)
 */
export async function signedUp(
  page: Page,
  options: { email?: string; displayName?: string } = {},
): Promise<{ email: string; displayName: string }> {
  const result = await signup(page, options);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: result.displayName })).toBeVisible();
  return result;
}

/** 見出しのメニューからログアウトし、ログインの画面が出るまで待つ */
export async function logout(page: Page, displayName: string): Promise<void> {
  await openUserMenu(page, displayName);
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await expectLoginPage(page);
}

/** S-1 でログインする */
export async function login(page: Page, email: string): Promise<void> {
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill(PASSWORD);
  await page.getByRole("button", { name: "ログイン" }).click();
}

/** ログインし、見出しに表示名が出るまで待つ */
export async function loggedIn(page: Page, email: string, displayName: string): Promise<void> {
  await login(page, email);
  await expect(page.getByRole("button", { name: displayName })).toBeVisible();
}

/** 見出しの、自分の名前のメニューを開く */
export async function openUserMenu(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: displayName }).click();
}
