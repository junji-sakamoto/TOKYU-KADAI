// イベントの E2E で使う手伝い(段階2の events.spec.ts から移した。段階3の search.spec.ts でも使う)
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** 今日から days 日後の、日本時間の日付 "2027-01-10" */
export function jstDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** "2027-01-10" を、画面の出し方 "1月10日(日)" の正規表現にする(曜日は問わない)。今年でなければ年も付く(画面設計 4章) */
export function dayPattern(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `(?:\\d{4}年)?${m}月${d}日\\(.\\)`;
}

/** テストごとに違う文字(一覧に、ほかのテストのイベントも並ぶため) */
export const uniqueTitle = (label: string) => `${label} ${Date.now().toString(36)}`;

export type EventOptions = {
  title: string;
  start: string;
  end: string;
  tags?: string[];
  online?: string;
  publish?: boolean;
  description?: string;
};

/** S-5 でイベントを作る。終わると S-4 が開いている。イベントの ID を返す */
export async function createEvent(page: Page, o: EventOptions): Promise<string> {
  await page.goto("/events/new");
  await page.getByRole("textbox", { name: /^タイトル/ }).fill(o.title);
  await page.getByLabel(/^カテゴリ/).selectOption({ label: "プログラミング" });
  for (const tag of o.tags ?? []) {
    await page.getByRole("combobox", { name: /^タグ/ }).fill(tag);
    await page.getByRole("combobox", { name: /^タグ/ }).press("Enter");
  }
  // 日時は日付と時刻に分かれている(CR-006)。開始を入れると終了に初期値が入るので、そのあとで終了を入れ直す
  for (const [name, value] of [["開始の日時", o.start], ["終了の日時", o.end]] as const) {
    const [date, time] = value.split("T");
    await page.getByRole("textbox", { name }).fill(date);
    await page.getByRole("combobox", { name: `${name}の時刻` }).selectOption(time);
  }
  if (o.online) {
    await page.getByRole("radio", { name: "オンライン" }).check();
    await page.getByRole("textbox", { name: /^参加用の URL/ }).fill(o.online);
  } else {
    await page.getByRole("textbox", { name: /^会場/ }).fill("渋谷〇〇ビル 5F");
  }
  await page.getByRole("spinbutton", { name: /^定員/ }).fill("30");
  await page.getByRole("textbox", { name: /^説明/ }).fill(o.description ?? "はじめて React を触る人向けの勉強会です。");
  await page.getByRole("button", { name: o.publish ? "公開する" : "下書きで保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: o.publish ? "公開しました" : "下書きで保存しました" })).toBeVisible();
  await expect(page).toHaveURL(/\/events\/\d+$/);
  return page.url().split("/").at(-1)!;
}

/** 確かめのダイアログを出して、確定する */
export async function confirm(page: Page, button: string, confirmLabel: string): Promise<void> {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: confirmLabel }).click();
}

/** アクセシビリティの重大な違反 */
export async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    // 失敗したときに、どの部分かが分かるよう、場所(target)も出す
    .map((v) => `${v.id}: ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`);
}
