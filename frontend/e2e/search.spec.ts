// 段階3：探す(docs/テスト設計/06_E2E.md E2E-19〜25、受け入れ条件 AC-3-1〜AC-3-7)。
// 本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。
// 一覧には、ほかのテストのイベントも並ぶので、テストごとに違う印(token)をタイトルに入れ、その印で探す。
// たくさんのイベントは、画面からではなく、同じログインのまま窓口(POST /api/events)で作る(速くするため)
import { expect, type Page, test } from "@playwright/test";
import { E2E_BASE_URL } from "./support/constants.ts";
import { jstDate, seriousViolations } from "./support/events.ts";
import { collectErrors, signedUp } from "./support/helpers.ts";

/** テストごとに違う印(英数字だけ。キーワードの1語として使う) */
const uniqueToken = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type ApiEvent = { title: string; days?: number; tags?: string[]; online?: boolean; capacity?: number; categoryId?: number };

/** 窓口で、公開中のイベントを作る。ブラウザと同じ Cookie を使う */
async function createByApi(page: Page, e: ApiEvent, index = 0): Promise<void> {
  const date = jstDate(e.days ?? 3);
  // 日本時間の 10:00 から、index 分ずつずらす(開始の早い順が決まるように)
  const startsAt = new Date(`${date}T01:00:00.000Z`);
  startsAt.setUTCMinutes(index);
  const response = await page.request.post("/api/events", {
    headers: { Origin: E2E_BASE_URL },
    data: {
      title: e.title,
      description: "探す画面の確かめのためのイベントです。",
      categoryId: e.categoryId ?? 1,
      tags: e.tags ?? [],
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
      deadlineAt: null,
      format: e.online ? "ONLINE" : "VENUE",
      venue: e.online ? null : "渋谷〇〇ビル 5F",
      onlineUrl: e.online ? "https://meet.example.com/search" : null,
      capacity: e.capacity ?? 30,
      publish: true,
    },
  });
  expect(response.status()).toBe(201);
}

/** 一覧に出ているイベントのタイトル(カードのリンク)が、この順になるまで待つ。条件を変えた直後は読み直しの途中なので、すぐには読まない */
async function expectTitles(page: Page, token: string, titles: string[]): Promise<void> {
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveText(titles);
}

/** キーワードの欄に入れて「探す」 */
async function searchKeyword(page: Page, keyword: string): Promise<void> {
  await page.getByRole("textbox", { name: "キーワード" }).fill(keyword);
  await page.getByRole("button", { name: "探す", exact: true }).click();
}

// E2E-19
test("キーワードで探すと、両方の言葉を含むものだけが出て、URL に残る。読み込み直しても、別のページで開いても同じ", async ({ page, context }) => {
  const errors = collectErrors(page);
  await signedUp(page, { displayName: "探す一郎" });
  const token = uniqueToken();
  await createByApi(page, { title: `${token} React 入門` }, 0);
  await createByApi(page, { title: `${token} React 応用` }, 1);
  await createByApi(page, { title: `${token} Vue 入門` }, 2);

  await page.goto("/");
  // 全角の空白で区切る(AC-3-1)
  await searchKeyword(page, `${token}　react　入門`);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${token}`));
  await expect(page.getByRole("link", { name: `${token} React 入門` })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(1);

  // AC-3-3
  const url = page.url();
  await page.reload();
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "キーワード" })).toHaveValue(`${token}　react　入門`);
  const another = await context.newPage();
  await another.goto(url);
  await expect(another.getByRole("link", { name: `${token} React 入門` })).toBeVisible();
  await expect(another.getByRole("link", { name: new RegExp(token) })).toHaveCount(1);
  expect(errors).toEqual([]);
});

// E2E-20
test("絞り込みを組み合わせ、条件の札の「×」で1つ、「条件をすべて消す」でまとめて消せる", async ({ page }) => {
  await signedUp(page, { displayName: "探す二郎" });
  const token = uniqueToken();
  await createByApi(page, { title: `${token} オンライン react`, online: true, tags: ["react"] }, 0);
  await createByApi(page, { title: `${token} 会場 react`, tags: ["react"] }, 1);
  await createByApi(page, { title: `${token} オンライン vue`, online: true, tags: ["vue"] }, 2);

  await page.goto(`/?q=${token}`);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(3);

  // AC-3-2：開催形式とタグ(カードのタグを押すと条件に入る)を組み合わせる
  await page.getByLabel("開催形式").selectOption({ label: "オンライン" });
  await expect(page).toHaveURL(/format=ONLINE/);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(2);
  await page.getByRole("button", { name: "タグ react で絞り込む" }).click();
  await expect(page).toHaveURL(/tag=react/);
  await expectTitles(page, token, [`${token} オンライン react`]);

  // AC-3-7：1つ消す
  await page.getByRole("button", { name: "条件「オンライン」を消す" }).click();
  await expect(page).not.toHaveURL(/format=/);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(2);
  // まとめて消す(キーワードも消えるので、ほかのテストのイベントも並ぶ)
  await page.getByRole("button", { name: "条件をすべて消す" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /^条件「/ })).toHaveCount(0);
});

// E2E-21
test("21件以上あるとき、下までスクロールすると続きが出て、同じイベントが2回出ない", async ({ page }) => {
  await signedUp(page, { displayName: "探す三郎" });
  const token = uniqueToken();
  for (let i = 0; i < 23; i++) await createByApi(page, { title: `${token} 第${String(i + 1).padStart(2, "0")}回` }, i);

  await page.goto(`/?q=${token}`);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(20);
  await page.getByText("続きを読み込む").scrollIntoViewIfNeeded();
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(23);
  const titles = await page.getByRole("link", { name: new RegExp(token) }).allTextContents();
  expect(new Set(titles).size).toBe(23);
  // 開始の早い順
  expect(titles).toEqual([...titles].sort());
  await expect(page.getByText("これ以上のイベントはありません")).toBeVisible();
});

// E2E-22
test("並べ替えと過去のイベントに切り替えられ、URL に残る", async ({ page }) => {
  await signedUp(page, { displayName: "探す四郎" });
  const token = uniqueToken();
  // 先に作ったほうが、開始も早い
  await createByApi(page, { title: `${token} 先に作った` }, 0);
  await createByApi(page, { title: `${token} あとで作った` }, 1);

  await page.goto(`/?q=${token}`);
  // 開始の早い順(初め)
  await expectTitles(page, token, [`${token} 先に作った`, `${token} あとで作った`]);
  await page.getByRole("combobox", { name: "並べ替え" }).last().selectOption({ label: "新しく作られた順" });
  await expect(page).toHaveURL(/sort=new/);
  await expect(page.getByRole("link", { name: new RegExp(token) }).first()).toHaveText(`${token} あとで作った`);
  await page.getByRole("combobox", { name: "並べ替え" }).last().selectOption({ label: "申込の多い順" });
  await expect(page).toHaveURL(/sort=popular/);

  // 過去のイベント(これから開催のものは出ない)
  await page.getByRole("tab", { name: "過去のイベント" }).click();
  await expect(page).toHaveURL(/past=1/);
  await expect(page.getByText("条件に合うイベントはありません")).toBeVisible();
  await page.getByRole("tab", { name: "これから開催" }).click();
  await expect(page).not.toHaveURL(/past=1/);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(2);
});

// E2E-23
test("URL の条件の形がおかしいときは、その条件を外して読み、お知らせを出す", async ({ page }) => {
  await signedUp(page, { displayName: "探す五郎" });
  const token = uniqueToken();
  await createByApi(page, { title: `${token} 形の確かめ` });
  await page.goto(`/?q=${token}&from=2027-02-30&format=HYBRID`);
  await expect(page.getByText("検索の条件に誤りがあったため、一部の条件を外しました")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/\\?q=${token}$`));
  await expect(page.getByRole("link", { name: `${token} 形の確かめ` })).toBeVisible();
});

// E2E-24
test("条件を付けた探す画面に、アクセシビリティの重大な違反がない", async ({ page }) => {
  await signedUp(page, { displayName: "探す六郎" });
  const token = uniqueToken();
  await createByApi(page, { title: `${token} 見やすさ`, tags: ["react"] });
  await page.goto(`/?q=${token}&tag=react&available=1&from=${jstDate(1)}`);
  await expect(page.getByRole("link", { name: `${token} 見やすさ` })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  // 日付のカレンダー(CR-008)を開いた状態でも
  await page.getByRole("textbox", { name: "この日まで" }).click();
  await expect(page.getByRole("dialog", { name: "この日までのカレンダー" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

/** 日付の欄を押して自前のカレンダーを開き、＋で月を進めて、date("2027-01-10")の日を押す */
async function pickDate(page: Page, name: string, date: string): Promise<void> {
  const [y, m, d] = date.split("-").map(Number);
  await page.getByRole("textbox", { name }).click();
  const calendar = page.getByRole("dialog", { name: `${name}のカレンダー` });
  const day = calendar.getByRole("button", { name: `${y}年${m}月${d}日`, exact: true });
  // テストを流す日によっては、翌月にある(何日後かは小さいので、多くても1回)
  for (let i = 0; i < 2 && !(await day.isVisible()); i++) await calendar.getByRole("button", { name: "翌月" }).click();
  await day.click();
  await expect(calendar).toBeHidden();
}

// E2E-25
test("日付の欄は自前のカレンダーで選べ、選んだ日で絞り込み、札の×で欄も空になる（CR-008）", async ({ page }) => {
  await signedUp(page, { displayName: "探す七郎" });
  const token = uniqueToken();
  await createByApi(page, { title: `${token} 3日後`, days: 3 });
  await createByApi(page, { title: `${token} 5日後`, days: 5 });
  const day3 = jstDate(3);
  const day5 = jstDate(5);

  await page.goto(`/?q=${token}`);
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(2);

  await pickDate(page, "この日から", day5);
  await expect(page).toHaveURL(new RegExp(`from=${day5}`));
  await expect(page.getByRole("textbox", { name: "この日から" })).toHaveValue(day5.replaceAll("-", "/"));
  await expectTitles(page, token, [`${token} 5日後`]);

  // 範囲が逆
  await pickDate(page, "この日まで", day3);
  await expect(page.getByRole("alert")).toHaveText("日付の範囲が正しくありません");
  await expect(page).not.toHaveURL(/to=/);

  // 札の×で欄も空
  await page.getByRole("button", { name: `条件「${day5}〜」を消す` }).click();
  await expect(page).not.toHaveURL(/from=/);
  await expect(page.getByRole("textbox", { name: "この日から" })).toHaveValue("");
  await expect(page.getByRole("link", { name: new RegExp(token) })).toHaveCount(2);
});
