// 試作のダミーのデータ。データ設計の表と同じ形で持つ。
// イベントの日時は「今日」(日本時間)から数えて作るので、いつ開いても受付の状態がそろう
import { TZDate } from "@date-fns/tz";
import { TIME_ZONE, nowJst, toIsoUtc } from "../lib/datetime";
import type { Category, EventFormat, EventStatus, InquiryCategory, InquiryStatus, NotificationType } from "../api/types";

export type UserRow = {
  id: string;
  email: string;
  password: string;
  displayName: string;
  bio: string | null;
};
export type EventRow = {
  id: string;
  organizerId: string;
  categoryId: number;
  title: string;
  description: string;
  status: EventStatus;
  format: EventFormat;
  venue: string | null;
  onlineUrl: string | null;
  startsAt: string;
  endsAt: string;
  deadlineAt: string;
  capacity: number;
  registeredCount: number;
  tags: string[];
  publishedAt: string | null;
  createdAt: string;
};
export type RegistrationRow = {
  eventId: string;
  userId: string;
  status: "REGISTERED" | "CANCELED";
  registeredAt: string;
  canceledAt: string | null;
  createdAt: string;
};
export type NotificationRow = {
  id: string;
  userId: string;
  /** イベントの通知か、問い合わせの通知のどちらか一方(データ設計 2.9) */
  eventId: string | null;
  inquiryId: string | null;
  type: NotificationType;
  actorId: string | null;
  eventTitle: string | null;
  readAt: string | null;
  createdAt: string;
};

export type QuestionRow = {
  id: string;
  eventId: string;
  userId: string;
  body: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
};
export type AnnouncementRow = {
  id: string;
  eventId: string;
  title: string;
  body: string;
  recipientCount: number;
  createdAt: string;
};
export type InquiryRow = {
  id: string;
  userId: string;
  category: InquiryCategory;
  subject: string;
  body: string;
  status: InquiryStatus;
  authorReadAt: string;
  createdAt: string;
};
export type InquiryReplyRow = {
  id: string;
  inquiryId: string;
  userId: string;
  fromOperator: boolean;
  body: string;
  createdAt: string;
};
export type FeedbackRow = {
  id: string;
  eventId: string;
  userId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
};

export type Db = {
  users: UserRow[];
  categories: Category[];
  events: EventRow[];
  registrations: RegistrationRow[];
  notifications: NotificationRow[];
  questions: QuestionRow[];
  announcements: AnnouncementRow[];
  inquiries: InquiryRow[];
  inquiryReplies: InquiryReplyRow[];
  feedbacks: FeedbackRow[];
  seq: number;
};

/** デモで使う、ダミーの招待コードとパスワード(本物ではない) */
export const DEMO_INVITE_CODE = "DEMO-2027";
export const DEMO_PASSWORD = "demo1234";
/** 試作の運営者(本番では環境変数 OPERATOR_EMAILS。機能定義書 08 2章)。ダミーのアドレス */
export const DEMO_OPERATOR_EMAILS = ["tanaka@example.com"];

export const CATEGORIES: Category[] = [
  { id: 1, slug: "programming", name: "プログラミング" },
  { id: 2, slug: "web", name: "Web 開発" },
  { id: 3, slug: "data-ai", name: "データ・AI" },
  { id: 4, slug: "infra", name: "インフラ・クラウド" },
  { id: 5, slug: "design", name: "デザイン" },
  { id: 6, slug: "career", name: "キャリア" },
  { id: 7, slug: "business", name: "ビジネス" },
  { id: 8, slug: "other", name: "その他" },
];

const MAIN_USERS: UserRow[] = [
  { id: "1", email: "yamada@example.com", password: DEMO_PASSWORD, displayName: "山田太郎", bio: "週末に勉強会を開いています。React と PostgreSQL が好きです。" },
  { id: "2", email: "sato@example.com", password: DEMO_PASSWORD, displayName: "佐藤花子", bio: "デザインとアクセシビリティの勉強会を主催しています。" },
  { id: "3", email: "suzuki@example.com", password: DEMO_PASSWORD, displayName: "鈴木一郎", bio: null },
  { id: "4", email: "tanaka@example.com", password: DEMO_PASSWORD, displayName: "田中次郎", bio: "インフラエンジニア。AWS と Kubernetes。" },
];

const EXTRA_NAMES = [
  "高橋 美咲", "伊藤 健太", "渡辺 さくら", "中村 大輔", "小林 結衣", "加藤 翔", "吉田 葵", "山本 蓮",
  "松本 陽菜", "井上 悠真", "木村 芽依", "林 大和", "清水 凛", "山崎 湊", "森 結菜", "池田 樹",
  "橋本 心春", "阿部 陸", "石川 美月", "山下 颯太", "中島 紬", "石井 朝陽", "小川 杏", "前田 律",
  "岡田 澪", "長谷川 奏", "藤田 紗希", "後藤 悠人", "近藤 七海", "村上 新", "遠藤 彩花", "青木 拓海",
  "坂本 莉子", "斉藤 晴", "福田 柚希", "太田 優斗", "西村 愛", "藤井 蒼", "岡本 花音", "松田 隼",
  "中川 真央", "中野 海斗", "原田 千尋", "小野 光", "田村 詩", "竹内 匠", "金子 楓", "和田 涼",
  "中山 舞", "石田 航", "上田 咲", "森田 圭", "原 栞", "柴田 歩", "酒井 智", "工藤 遥",
  "横山 慧", "宮崎 雫", "宮本 駿", "内田 唯", "高木 亮", "安藤 夏美", "島田 隆", "谷口 萌",
  "大野 朔", "丸山 京香", "今井 洸", "河野 実", "藤原 美羽", "小島 晃", "武田 優", "村田 環",
  "上野 涼介", "杉山 千夏", "増田 尚", "小山 栞奈", "大塚 誠", "平野 絢", "菅原 一輝", "久保 葉月",
  "松井 剛", "千葉 碧", "岩崎 透", "桜井 麗", "木下 拓", "野口 明日香", "松尾 慎", "菊地 楓花",
  "野村 一真", "新井 ひなた", "渡部 雅", "佐々木 朋", "山口 柊", "松岡 静", "高田 匠海", "古川 結",
  "望月 創", "飯田 香澄", "小松 爽", "北村 小春",
];

/** 今日(日本時間)から days 日後の hh:mm(日本時間)を、UTC の ISO にする */
function at(days: number, hh: number, mm = 0): string {
  const today = nowJst();
  return toIsoUtc(
    new TZDate(today.getFullYear(), today.getMonth(), today.getDate() + days, hh, mm, 0, 0, TIME_ZONE),
  );
}

/** 今から minutes 分後 */
function fromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

type EventSpec = {
  title: string;
  organizerId: string;
  categoryId: number;
  tags: string[];
  start: string;
  end: string;
  deadline?: string;
  capacity: number;
  registered: number;
  canceled?: number;
  format: EventFormat;
  status?: EventStatus;
  /** 山田さん(id 1)が申し込んでいるか */
  yamada?: boolean;
  description?: string;
  /** 何日前に作ったか */
  createdDaysAgo?: number;
};

const SHIBUYA = "東京都渋谷区〇〇 1-2-3 〇〇ビル 5F";
const ONLINE = "https://meet.example.com/abc-defg-hij";

function specs(): EventSpec[] {
  return [
    { title: "React 入門ハンズオン", organizerId: "1", categoryId: 1, tags: ["react", "初心者"], start: at(3, 10), end: at(3, 12), capacity: 30, registered: 18, canceled: 3, format: "VENUE",
      description: "はじめて React を触る人向けのハンズオンです。\nコンポーネント、状態、イベントの3つを、手を動かしながら学びます。\n\n持ち物：ノートパソコン（Node.js を入れておいてください）" },
    { title: "深夜のもくもく会（日付をまたぐ回）", organizerId: "2", categoryId: 8, tags: ["もくもく会"], start: at(2, 23, 30), end: at(3, 0, 30), capacity: 10, registered: 10, format: "ONLINE",
      description: "23:30 から翌 0:30 まで、それぞれの作業を進めます。日本時間の0時をまたぐイベントの見本です。" },
    { title: "TypeScript 型パズル勉強会", organizerId: "3", categoryId: 1, tags: ["typescript"], start: at(5, 19), end: at(5, 21), capacity: 20, registered: 17, format: "VENUE", yamada: true },
    { title: "はじめての Docker", organizerId: "4", categoryId: 4, tags: ["docker", "初心者"], start: at(7, 14), end: at(7, 17), capacity: 40, registered: 12, format: "ONLINE", yamada: true },
    { title: "デザイン思考ワークショップ", organizerId: "2", categoryId: 5, tags: ["ux", "ワークショップ"], start: at(1, 13), end: at(1, 16), deadline: fromNow(-60), capacity: 24, registered: 11, format: "VENUE",
      description: "締め切りを過ぎたイベントの見本です。" },
    { title: "生成 AI で作る業務アプリ", organizerId: "3", categoryId: 3, tags: ["ai", "python"], start: at(10, 19, 30), end: at(10, 21), capacity: 100, registered: 64, format: "ONLINE" },
    { title: "キャリア相談会（エンジニア転職）", organizerId: "4", categoryId: 6, tags: ["転職"], start: at(14, 10), end: at(14, 12), capacity: 15, registered: 3, format: "VENUE" },
    { title: "SQL チューニング入門", organizerId: "1", categoryId: 4, tags: ["postgresql", "sql"], start: at(9, 19), end: at(9, 21), capacity: 25, registered: 9, canceled: 1, format: "VENUE" },
    { title: "Web アクセシビリティ勉強会", organizerId: "2", categoryId: 2, tags: ["a11y"], start: fromNow(-30), end: fromNow(90), capacity: 30, registered: 21, format: "ONLINE", yamada: true,
      description: "開催中のイベントの見本です。" },
    { title: "Kubernetes ハンズオン", organizerId: "4", categoryId: 4, tags: ["kubernetes"], start: at(6, 13), end: at(6, 17), capacity: 20, registered: 8, format: "VENUE", status: "CANCELED", yamada: true,
      description: "講師の都合により中止になりました。中止のイベントの見本です。" },
    { title: "Next.js で作るブログ（下書き）", organizerId: "1", categoryId: 2, tags: ["nextjs", "react"], start: at(20, 13), end: at(20, 16), capacity: 20, registered: 0, format: "VENUE", status: "DRAFT",
      description: "下書きのイベントの見本です。主催者にだけ見えます。" },
    { title: "深夜のコードレビュー会（0時ちょうど開始）", organizerId: "3", categoryId: 1, tags: ["レビュー"], start: at(8, 0), end: at(8, 1, 30), capacity: 12, registered: 5, format: "ONLINE",
      description: "日本時間の 0:00 ちょうどに始まるイベントの見本です。UTC では前の日の 15:00 です。" },
    { title: "LT 大会（ライトニングトーク）", organizerId: "4", categoryId: 8, tags: ["lt"], start: at(12, 19), end: at(12, 21, 30), capacity: 50, registered: 31, format: "VENUE" },
    { title: "Python データ分析入門", organizerId: "3", categoryId: 3, tags: ["python", "pandas"], start: at(16, 13), end: at(16, 17), capacity: 30, registered: 8, format: "VENUE" },
    { title: "ビジネス英語 for エンジニア", organizerId: "2", categoryId: 7, tags: ["english"], start: at(11, 20), end: at(11, 21), capacity: 12, registered: 12, format: "ONLINE" },
    { title: "AWS 認定 対策会", organizerId: "4", categoryId: 4, tags: ["aws"], start: at(18, 10), end: at(18, 18), capacity: 20, registered: 5, format: "VENUE" },
    { title: "Vue と React を比べてみる会", organizerId: "1", categoryId: 2, tags: ["react", "vue"], start: at(21, 19), end: at(21, 21), capacity: 30, registered: 4, format: "ONLINE" },
    { title: "2日間ハッカソン", organizerId: "3", categoryId: 1, tags: ["hackathon"], start: at(25, 10), end: at(26, 18), capacity: 40, registered: 22, format: "VENUE" },
    { title: "朝活もくもく会", organizerId: "2", categoryId: 8, tags: ["もくもく会", "朝活"], start: at(1, 7), end: at(1, 8, 30), capacity: 20, registered: 6, format: "ONLINE", yamada: true },
    { title: "Rust 入門", organizerId: "4", categoryId: 1, tags: ["rust", "初心者"], start: at(28, 13), end: at(28, 17), capacity: 25, registered: 7, format: "VENUE" },
    { title: "Figma でつくる UI", organizerId: "2", categoryId: 5, tags: ["figma", "ui"], start: at(15, 19), end: at(15, 21), capacity: 20, registered: 14, format: "ONLINE" },
    { title: "Git と GitHub の使い方", organizerId: "3", categoryId: 1, tags: ["git", "初心者"], start: at(4, 19), end: at(4, 21), capacity: 30, registered: 25, format: "VENUE" },
    { title: "テスト駆動開発のはじめ方", organizerId: "4", categoryId: 1, tags: ["tdd", "テスト"], start: at(13, 19), end: at(13, 21), capacity: 20, registered: 10, format: "ONLINE" },
    { title: "Go で作る Web API", organizerId: "3", categoryId: 2, tags: ["go"], start: at(22, 13), end: at(22, 17), capacity: 25, registered: 2, format: "VENUE" },
    { title: "個人開発の始め方（座談会）", organizerId: "2", categoryId: 6, tags: ["個人開発"], start: at(17, 20), end: at(17, 21, 30), capacity: 40, registered: 19, format: "ONLINE" },
    // 過去のイベント
    { title: "Git 入門（前回）", organizerId: "1", categoryId: 1, tags: ["git", "初心者"], start: at(-7, 10), end: at(-7, 12), capacity: 20, registered: 20, canceled: 2, format: "VENUE", createdDaysAgo: 30 },
    { title: "Figma 基礎", organizerId: "2", categoryId: 5, tags: ["figma"], start: at(-3, 19), end: at(-3, 21), capacity: 20, registered: 15, format: "ONLINE", yamada: true, createdDaysAgo: 20 },
    { title: "年末 LT 大会", organizerId: "4", categoryId: 8, tags: ["lt"], start: at(-14, 19), end: at(-14, 21), capacity: 50, registered: 42, format: "VENUE", yamada: true, createdDaysAgo: 40 },
  ];
}

export function createSeed(): Db {
  const now = Date.now();
  const extras: UserRow[] = EXTRA_NAMES.map((name, i) => ({
    id: String(100 + i),
    email: `user${i}@example.com`,
    password: DEMO_PASSWORD,
    displayName: name.replace(" ", ""),
    bio: null,
  }));
  const db: Db = {
    users: [...MAIN_USERS, ...extras],
    categories: CATEGORIES,
    events: [],
    registrations: [],
    notifications: [],
    questions: [],
    announcements: [],
    inquiries: [],
    inquiryReplies: [],
    feedbacks: [],
    seq: 1000,
  };

  specs().forEach((s, i) => {
    const id = String(i + 1);
    const createdAt = new Date(now - (s.createdDaysAgo ?? 14 - (i % 10)) * 86_400_000).toISOString();
    const status = s.status ?? "PUBLISHED";
    db.events.push({
      id,
      organizerId: s.organizerId,
      categoryId: s.categoryId,
      title: s.title,
      description: s.description ?? `${s.title}のイベントです。どなたでも参加できます。\n\n内容は当日のお楽しみ。質問は会の中で受け付けます。`,
      status,
      format: s.format,
      venue: s.format === "VENUE" ? SHIBUYA : null,
      onlineUrl: s.format === "ONLINE" ? ONLINE : null,
      startsAt: s.start,
      endsAt: s.end,
      deadlineAt: s.deadline ?? s.start,
      capacity: s.capacity,
      registeredCount: 0,
      tags: s.tags,
      publishedAt: status === "DRAFT" ? null : createdAt,
      createdAt,
    });

    // 参加者を作る。山田さんが申し込むときは最初に入れ、残りはほかの利用者から順に入れる
    const others = extras.map((u) => u.id);
    const offset = (i * 7) % others.length;
    const rotated = [...others.slice(offset), ...others.slice(0, offset)];
    const pool = s.yamada ? ["1", ...rotated] : rotated;
    const span = Math.max(1, Math.round((now - Date.parse(createdAt)) / 86_400_000));
    for (let k = 0; k < s.registered + (s.canceled ?? 0); k++) {
      const userId = pool[k];
      const day = Math.min(span - 1, Math.floor((k * span) / Math.max(1, s.registered + 1)));
      const created = new Date(Date.parse(createdAt) + day * 86_400_000 + (k % 9) * 3_600_000).toISOString();
      const canceled = k >= s.registered;
      db.registrations.push({
        eventId: id,
        userId,
        status: canceled ? "CANCELED" : "REGISTERED",
        registeredAt: created,
        canceledAt: canceled ? new Date(Date.parse(created) + 86_400_000).toISOString() : null,
        createdAt: created,
      });
    }
    db.events[i].registeredCount = db.registrations.filter(
      (r) => r.eventId === id && r.status === "REGISTERED",
    ).length;
  });

  // 山田さんあての通知
  const n = (type: NotificationType, eventId: string, actorId: string | null, minutesAgo: number, read: boolean) => {
    const ev = db.events.find((e) => e.id === eventId)!;
    db.notifications.push({
      id: String(db.seq++),
      userId: "1",
      eventId,
      inquiryId: null,
      type,
      actorId,
      eventTitle: ev.title,
      readAt: read ? new Date(now - minutesAgo * 60_000 + 60_000).toISOString() : null,
      createdAt: new Date(now - minutesAgo * 60_000).toISOString(),
    });
  };
  n("REMINDER", "19", null, 20, false);
  n("NEW_REGISTRATION", "1", "103", 45, false);
  n("EVENT_CANCELED", "10", null, 180, false);
  n("REGISTRATION_CONFIRMED", "4", null, 60 * 26, true);
  n("REGISTRATION_CANCELED", "8", "110", 60 * 30, true);
  n("EVENT_UPDATED", "3", null, 60 * 50, true);

  // ---- やり取り(機能定義書 08)の見本 ----
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const id = () => String(db.seq++);

  // 質問：React 入門(主催 山田さん)に、答えたもの・まだのもの。TypeScript 型パズル(主催 鈴木さん)に山田さんの質問
  db.questions.push(
    { id: id(), eventId: "1", userId: "103", body: "React をまったく触ったことがなくても参加できますか？", answer: "はい、大丈夫です。JavaScript の基本（変数と関数）がわかれば、ついてこられる内容です。", answeredAt: ago(60 * 20), createdAt: ago(60 * 24) },
    { id: id(), eventId: "1", userId: "3", body: "当日、電源はありますか？", answer: null, answeredAt: null, createdAt: ago(90) },
    { id: id(), eventId: "3", userId: "1", body: "TypeScript の経験は半年ほどですが、難しすぎないでしょうか？", answer: null, answeredAt: null, createdAt: ago(60 * 5) },
  );
  n("QUESTION_POSTED", "1", "3", 90, false);

  // お知らせ：TypeScript 型パズル(山田さんが申し込み中)と、React 入門(山田さんが主催)
  db.announcements.push(
    { id: id(), eventId: "3", title: "当日の持ち物について", body: "ノートパソコンと、TypeScript Playground を開けるブラウザをお持ちください。\n会場の Wi-Fi はあります。", recipientCount: 17, createdAt: ago(60 * 3) },
    { id: id(), eventId: "1", title: "会場の入り方", body: "ビルの正面玄関は閉まっているため、裏の通用口からお入りください。受付は 5F です。", recipientCount: 18, createdAt: ago(60 * 30) },
  );
  n("ANNOUNCEMENT", "3", null, 60 * 3, false);

  // 問い合わせ：山田さんの(運営が返信済み)、佐藤さんの(未対応)、ほかの人の(完了)
  const inq1 = id();
  db.inquiries.push(
    { id: inq1, userId: "1", category: "BUG", subject: "カレンダーで週の表示が崩れる", body: "スマートフォンで週の表示にすると、イベントの名前が重なって読めません。\n機種は iPhone、ブラウザは Safari です。", status: "IN_PROGRESS", authorReadAt: ago(60 * 10), createdAt: ago(60 * 12) },
    { id: id(), userId: "2", category: "REQUEST", subject: "イベントに画像を付けたい", body: "一覧で目立たせたいので、イベントに画像を1枚付けられるとうれしいです。", status: "OPEN", authorReadAt: ago(60 * 2), createdAt: ago(60 * 2) },
    { id: id(), userId: "105", category: "OTHER", subject: "表示名を変えたい", body: "表示名はどこで変えられますか？", status: "CLOSED", authorReadAt: ago(60 * 40), createdAt: ago(60 * 48) },
  );
  db.inquiryReplies.push(
    { id: id(), inquiryId: inq1, userId: "4", fromOperator: true, body: "お知らせありがとうございます。同じ状態になることを確かめました。スマートフォンでは、週の表示の代わりに日ごとの一覧にするよう直します。", createdAt: ago(60 * 6) },
  );
  db.inquiryReplies.push(
    { id: id(), inquiryId: db.inquiries[2].id, userId: "4", fromOperator: true, body: "右上のメニューの「プロフィール」から「編集」で変えられます。", createdAt: ago(60 * 45) },
  );
  db.notifications.push({ id: id(), userId: "1", eventId: null, inquiryId: inq1, type: "INQUIRY_REPLIED", actorId: null, eventTitle: null, readAt: null, createdAt: ago(60 * 6) });

  // アンケート：Git 入門(前回。主催 山田さん)に、参加した人の回答。年末 LT 大会は山田さんが送信済み
  const comments = ["とてもわかりやすかったです。", null, "演習の時間がもう少しほしかったです。", "次回も参加したいです！", null, "資料が丁寧でした。"];
  const ratings = [5, 4, 3, 5, 4, 5];
  const attendees = db.registrations.filter((r) => r.eventId === "26" && r.status === "REGISTERED").slice(0, ratings.length);
  attendees.forEach((r, k) =>
    db.feedbacks.push({ id: id(), eventId: "26", userId: r.userId, rating: ratings[k], comment: comments[k], createdAt: ago(60 * 24 * (6 - k * 0.5)) }),
  );
  db.feedbacks.push({ id: id(), eventId: "28", userId: "1", rating: 4, comment: "LT の時間配分がちょうどよかったです。", createdAt: ago(60 * 24 * 12) });
  return db;
}
