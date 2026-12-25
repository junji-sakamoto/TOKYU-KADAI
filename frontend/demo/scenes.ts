// 機能ごとの場面(docs/機能紹介.md)。say() の文が、動画の下のテロップになる
import type { Locator, Page } from "@playwright/test";
import { jstDate } from "../e2e/support/events.ts";
import { INVITE_CODE, PASSWORD } from "./stage.ts";

export type Who = "sakura" | "ken" | "operator" | null;
/** テロップを出し、読み終わるまで待つ */
export type Say = (text: string) => Promise<void>;
export type Scene = {
  id: string;
  title: string;
  /** one：1画面、two：2人の画面を並べる、phone：スマートフォンの幅 */
  layout: "one" | "two" | "phone";
  /** 画面ごとの、ログインする人(null はログインしない)と、はじめに開く場所 */
  screens: { who: Who; path: string }[];
  play: (say: Say, a: Page, b: Page) => Promise<void>;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** 押して、結果を見せる間を置く */
async function click(target: Locator, ms = 900): Promise<void> {
  await target.click();
  await wait(ms);
}
/** 1文字ずつ打つ */
async function type(target: Locator, text: string): Promise<void> {
  await target.click();
  await target.pressSequentially(text, { delay: 45 });
  await wait(250);
}
/** なめらかに動かして、その場所を画面の上のほうに出す */
async function show(target: Locator, ms = 1200): Promise<void> {
  await target.waitFor();
  await target.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" }));
  await wait(ms);
}
const top = async (page: Page) => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await wait(700);
};
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name, exact: true });
const box = (page: Page, name: RegExp | string) => page.getByRole("textbox", { name });
const inDialog = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name });
const bell = (page: Page) => page.getByRole("banner").getByRole("link", { name: /^通知/ });

export const SCENES: Scene[] = [
  {
    id: "01-login",
    title: "新規登録とログイン",
    layout: "one",
    screens: [{ who: null, path: "/login" }],
    play: async (say, p) => {
      await say("招待コードを持っている人だけが、新規登録できる");
      await click(link(p, /新規登録/));
      await type(p.getByLabel("招待コード"), INVITE_CODE);
      await type(p.getByLabel("メールアドレス"), "demo-hana@example.com");
      await type(p.getByLabel("表示名"), "中川 花");
      await type(p.getByLabel(/^パスワード\s*必須$/), "abc");
      await say("入力に誤りがあると、その場で案内が出る");
      await click(button(p, "登録する"), 1800);
      await p.getByLabel(/^パスワード\s*必須$/).fill("");
      await type(p.getByLabel(/^パスワード\s*必須$/), PASSWORD);
      await type(p.getByLabel("パスワード（確認）"), PASSWORD);
      await say("登録すると、そのままログインした状態になる");
      await click(button(p, "登録する"), 2200);
      await say("次からは、メールアドレスとパスワードでログイン");
      await click(button(p, /中川 花/), 500);
      await click(p.getByRole("menuitem", { name: "ログアウト" }));
      await type(p.getByLabel("メールアドレス"), "demo-hana@example.com");
      await type(p.getByLabel("パスワード"), PASSWORD);
      await click(button(p, "ログイン"), 2000);
    },
  },
  {
    id: "02-create-event",
    title: "イベントを作る",
    layout: "one",
    screens: [{ who: "sakura", path: "/" }],
    play: async (say, p) => {
      await say("「イベントを作る」から、勉強会を作る");
      await click(link(p, "＋ イベントを作る"));
      await type(box(p, /^タイトル/), "はじめての Git 勉強会");
      await p.getByLabel(/^カテゴリ/).selectOption({ label: "プログラミング" });
      await type(p.getByRole("combobox", { name: /^タグ/ }), "git");
      await p.getByRole("combobox", { name: /^タグ/ }).press("Enter");
      await say("日付はカレンダーから、時刻は15分ごとに選べる");
      const [y, m, d] = jstDate(20).split("-");
      await click(box(p, "開始の日時"), 1300);
      await type(box(p, "開始の日時"), `${y}${m}${d}`);
      await p.getByRole("combobox", { name: "開始の日時の時刻" }).selectOption("13:00");
      await wait(900);
      await show(p.getByRole("radio", { name: "オンライン" }), 700);
      await say("会場かオンラインかを選び、定員と説明を入れる");
      await click(p.getByRole("radio", { name: "オンライン" }), 500);
      await type(box(p, /^参加用の URL/), "https://meet.example.com/git");
      await p.getByRole("spinbutton", { name: /^定員/ }).fill("20");
      await type(box(p, /^説明/), "Git の基本を、手を動かしながら覚えます。");
      await say("公開すると、ほかの人が申し込めるようになる");
      await click(button(p, "公開する"), 2600);
    },
  },
  {
    id: "03-search",
    title: "探す",
    layout: "one",
    screens: [{ who: "ken", path: "/" }],
    play: async (say, p) => {
      await say("これから開催されるイベントが、早い順に並ぶ");
      await show(p.getByRole("tab", { name: "これから開催" }));
      await top(p);
      await say("キーワードで、題と説明から探す");
      await type(box(p, "キーワード"), "react");
      await click(button(p, "探す"), 1800);
      await click(button(p, "条件をすべて消す"));
      await say("開催形式や、席の空きがあるかどうかで絞り込む");
      await p.getByLabel("開催形式").selectOption({ label: "オンライン" });
      await wait(1000);
      await click(p.getByLabel(/空き/), 1500);
      await click(button(p, "条件「オンライン」を消す"), 1200);
      await say("申込の多い順などに並べ替えられる");
      // 「並べ替え」の欄は、スマートフォン用と合わせて2つある。見えているほうを使う
      await p.getByLabel("並べ替え").filter({ visible: true }).selectOption({ label: "申込の多い順" });
      await wait(500);
      await show(p.getByRole("tab", { name: "これから開催" }), 1600);
      await say("終わったイベントも見られる");
      await click(p.getByRole("tab", { name: "過去のイベント" }), 2000);
    },
  },
  {
    id: "04-register",
    title: "申し込み",
    layout: "one",
    screens: [{ who: "ken", path: "/?q=react" }],
    play: async (say, p) => {
      await say("イベントを開いて、申し込む");
      await click(link(p, "React 入門ハンズオン"), 1300);
      await click(button(p, "申し込む"), 1200);
      await click(inDialog(p, "申し込む"), 2000);
      await say("申し込んだイベントは「参加予定」に並ぶ");
      await click(link(p, "参加予定"), 2000);
      await say("開始の時刻までは、キャンセルできる");
      await click(link(p, "React 入門ハンズオン"));
      await click(button(p, "キャンセルする"), 1100);
      await click(inDialog(p, "キャンセルする"), 1900);
      await say("満席のイベントには、申し込めない");
      await click(link(p, "探す"));
      await type(box(p, "キーワード"), "添削会");
      await click(button(p, "探す"), 900);
      await click(link(p, "UI デザイン添削会"), 700);
      await show(p.locator("#register-reason"), 2200);
    },
  },
  {
    id: "05-organizer",
    title: "主催者の画面",
    layout: "one",
    screens: [{ who: "sakura", path: "/" }],
    play: async (say, p) => {
      await say("自分のイベントが、公開中・下書き・終了・中止に分かれて並ぶ");
      await click(link(p, "主催"), 1300);
      await click(p.getByRole("tab", { name: /^下書き/ }), 1000);
      await click(p.getByRole("tab", { name: /^公開中/ }), 900);
      await say("申込の数と、日ごとのグラフが見られる");
      await click(p.locator("article").filter({ has: link(p, "React 入門ハンズオン") }).getByRole("link", { name: "参加者と数字" }), 2400);
      await say("参加者の一覧は、CSV で書き出して Excel で開ける");
      await show(p.getByRole("heading", { name: /^参加者（/ }));
      await click(button(p, "CSV で書き出す"), 1600);
      await say("終わったイベントも、あとから見直せる");
      await click(link(p, "主催"));
      await click(p.getByRole("tab", { name: /^終了/ }), 1900);
    },
  },
  {
    id: "06-notification",
    title: "通知",
    layout: "two",
    screens: [{ who: "sakura", path: "/me/events" }, { who: "ken", path: "/?q=docker" }],
    play: async (say, a, b) => {
      await say("左は主催者の山本さん、右は参加者の高橋さん");
      await click(link(b, "Docker でつくる開発環境"));
      await say("申し込むと、再読み込みなしで主催者のベルに届く");
      await click(button(b, "申し込む"), 700);
      await click(inDialog(b, "申し込む"), 2600);
      await say("一覧を開くと既読になり、ベルの数が消える");
      await click(bell(a), 3000);
      await click(a.getByRole("main").getByRole("link", { name: /Docker でつくる開発環境/ }).first(), 1300);
      await say("イベントを中止すると、参加者にすぐ知らせる");
      await click(button(a, /中止/), 1000);
      await click(inDialog(a, "中止する"), 2600);
      await click(bell(b), 2400);
    },
  },
  {
    id: "07-calendar",
    title: "カレンダー",
    layout: "one",
    screens: [{ who: "ken", path: "/" }],
    play: async (say, p) => {
      await say("公開中のイベントを、月のカレンダーで見る");
      await click(link(p, "カレンダー"), 2200);
      await click(button(p, "次"), 1900);
      await click(button(p, "今日"), 1000);
      await say("自分が参加・主催するものだけにも切り替えられる");
      await click(button(p, "自分の予定"), 2200);
      await say("週の表示では、時間帯が分かる");
      await click(button(p, "すべてのイベント"), 700);
      await click(p.getByRole("tab", { name: "週" }), 1200);
      await show(p.getByRole("button").filter({ hasText: "TypeScript もくもく会" }).first(), 1800);
      await say("押すと、イベントの詳細が開く");
      await click(p.getByRole("button").filter({ hasText: "TypeScript もくもく会" }).first(), 2000);
    },
  },
  {
    id: "08-question",
    title: "質問",
    layout: "two",
    screens: [{ who: "sakura", path: "/me/events" }, { who: "ken", path: "/me/registrations" }],
    play: async (say, a, b) => {
      await say("右の参加者が、イベントの画面から主催者に質問する");
      await click(link(b, "TypeScript もくもく会"), 700);
      await show(button(b, "主催者に質問する"), 700);
      await click(button(b, "主催者に質問する"), 500);
      await type(box(b, /^主催者に質問する/), "途中で抜けてもいいですか？");
      await click(button(b, "質問する"), 1500);
      await say("左の主催者に通知が届き、開くと質問の欄に移る");
      await click(bell(a), 1200);
      await click(a.getByRole("main").getByRole("link", { name: /TypeScript もくもく会』に質問/ }).first(), 1300);
      await say("答えると、参加者の画面にもすぐに出る");
      await click(button(a, "答える"), 500);
      await type(box(a, /^答え/), "はい、大丈夫です。");
      await click(button(a, "保存する"), 2600);
    },
  },
  {
    id: "09-announcement",
    title: "お知らせ",
    layout: "two",
    screens: [{ who: "sakura", path: "/me/events" }, { who: "ken", path: "/me/registrations" }],
    play: async (say, a, b) => {
      await say("左の主催者が、申し込んだ人全員にお知らせを送る");
      await click(link(b, "TypeScript もくもく会"), 300);
      await click(link(a, "TypeScript もくもく会"), 800);
      await click(link(a, "お知らせを送る"), 700);
      await type(box(a, /^題/), "開始時刻について");
      await type(box(a, /^本文/), "19時ちょうどに始めます。");
      await click(button(a, "送る"), 900);
      await say("送ると、参加者のベルに通知が届く");
      await click(inDialog(a, "送る"), 2200);
      await say("お知らせは、イベントの画面でいつでも読める");
      await show(b.getByRole("heading", { name: "お知らせ", exact: true }), 2800);
    },
  },
  {
    id: "10-feedback",
    title: "アンケート",
    layout: "two",
    screens: [{ who: "sakura", path: "/me/events?tab=ended" }, { who: "ken", path: "/me/registrations?tab=past" }],
    play: async (say, a, b) => {
      await say("イベントが終わると、右の参加者がアンケートに答えられる");
      const past = b.locator("article").filter({ has: link(b, "HTML と CSS のきほん") });
      await click(past.getByRole("link", { name: "アンケートに答える" }), 900);
      await say("星の数と感想を、1回だけ送れる");
      await click(b.locator("label").filter({ has: b.getByRole("radio", { name: "星 5（5段階）" }) }), 500);
      await type(box(b, /^感想/), "とても分かりやすかったです。");
      await click(button(b, "送る"), 900);
      await click(inDialog(b, "送る"), 1900);
      await say("左の主催者は、平均と感想を見られる。名前は出ない");
      await click(a.locator("article").filter({ has: link(a, "HTML と CSS のきほん") }).getByRole("link", { name: "参加者と数字" }), 700);
      await show(a.getByRole("heading", { name: "アンケート" }), 3000);
    },
  },
  {
    id: "11-inquiry",
    title: "運営への問い合わせ",
    layout: "two",
    screens: [{ who: "ken", path: "/inquiries" }, { who: "operator", path: "/operator/inquiries" }],
    play: async (say, a, b) => {
      await say("左は利用者の高橋さん、右は運営者の画面");
      await say("困ったことや要望を、運営に送る");
      await click(button(a, "＋ 新しく問い合わせる"), 500);
      await a.getByLabel(/^種類/).selectOption({ label: "不具合" });
      await type(box(a, /^題/), "メールが届きません");
      await type(box(a, /^本文/), "申し込みの確認メールが見当たりません。");
      await click(button(a, "送る"), 1500);
      await say("運営者は、届いた問い合わせに返信する");
      await b.reload();
      await click(b.getByRole("link", { name: /メールが届きません/ }), 1000);
      await click(button(b, "運営として返信する"), 500);
      await type(box(b, /^運営として返信する/), "迷惑メールの中も見てみてください。");
      await click(button(b, "返信する"), 1000);
      await say("返信すると、利用者に通知が届く");
      await click(bell(a), 1500);
      await click(a.getByRole("main").getByRole("link", { name: /メールが届きません/ }).first(), 2200);
    },
  },
  {
    id: "12-phone",
    title: "スマートフォンの幅",
    layout: "phone",
    screens: [{ who: "ken", path: "/" }],
    play: async (say, p) => {
      const nav = (name: string) => p.getByRole("navigation", { name: "メイン（スマートフォン）" }).getByRole("link", { name });
      await say("スマートフォンの幅では、下のボタンで移る");
      await show(p.getByRole("tab", { name: "これから開催" }), 1500);
      await click(p.getByRole("link", { name: "TypeScript もくもく会" }).first(), 1800);
      await say("カレンダーや参加予定も、同じように使える");
      await click(nav("カレンダー"), 2200);
      await click(nav("参加予定"), 1700);
      await click(nav("通知"), 1900);
    },
  },
];
