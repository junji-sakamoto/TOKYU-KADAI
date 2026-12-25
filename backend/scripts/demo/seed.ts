// デモのデータ(docs/データ設計.md 5章)。手元の確かめと、機能の紹介の動画に使う。名前もイベントもすべて架空のもの。
// 終わったイベントや、何日にもわたる申し込みは画面から作れないので、データベースに直接入れる。
// 日時は、流した日を基準にする(いつ流しても「これから」「終了」などがそろう)
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const JST_OFFSET = 9 * HOUR;

export const DEMO_USERS = {
  sakura: { email: "demo-sakura@example.com", displayName: "山本 さくら", bio: "勉強会を開いています。はじめての方も歓迎です。" },
  ken: { email: "demo-ken@example.com", displayName: "高橋 健", bio: "Web 開発を勉強中です。" },
  misaki: { email: "demo-misaki@example.com", displayName: "鈴木 美咲", bio: "デザインとキャリアの会を開いています。" },
  operator: { email: "demo-operator@example.com", displayName: "運営担当", bio: null },
} as const;
type Main = keyof typeof DEMO_USERS;

/** 参加者数とグラフのための人 */
const EXTRA_NAMES = [
  "佐藤 陽菜", "田中 蓮", "伊藤 結衣", "渡辺 湊", "中村 葵", "小林 悠真", "加藤 凛", "吉田 樹", "山田 紬", "佐々木 蒼",
  "松本 芽依", "井上 大和", "木村 詩", "林 朝陽", "清水 莉子", "山崎 颯", "森 杏", "池田 律", "橋本 澪", "阿部 新",
  "石川 楓", "前田 奏", "藤田 咲良", "後藤 岳",
];

type DemoEvent = {
  key: string;
  by: "sakura" | "misaki";
  title: string;
  category: number;
  tags: string[];
  /** 今日から何日後か(日本時間)と、開始の時刻、長さ(時間) */
  day: number;
  time: string;
  hours: number;
  /** 日時を、今からの時間で決めるとき(開催中) */
  startsInHours?: number;
  /** 締め切りを、今からの時間で決めるとき(締め切り)。書かなければ開始と同じ */
  deadlineInHours?: number;
  online?: boolean;
  capacity: number;
  /** 申し込み中の、ほかの参加者の数と、キャンセルした人の数 */
  joined: number;
  canceled?: number;
  /** 申し込み中の、主な利用者 */
  main?: Main[];
  status?: "DRAFT" | "CANCELED";
  /** 何日前に公開したか */
  publishedDaysAgo?: number;
};

const EVENTS: DemoEvent[] = [
  // これから
  { key: "react", by: "sakura", title: "React 入門ハンズオン", category: 1, tags: ["react", "初心者歓迎"], day: 6, time: "13:00", hours: 3, capacity: 30, joined: 21, canceled: 3, publishedDaysAgo: 18 },
  { key: "tomorrow", by: "sakura", title: "TypeScript もくもく会", category: 1, tags: ["typescript", "もくもく会"], day: 1, time: "19:00", hours: 2, online: true, capacity: 20, joined: 8, main: ["ken"], publishedDaysAgo: 10 },
  { key: "full", by: "misaki", title: "UI デザイン添削会", category: 5, tags: ["figma", "デザイン"], day: 4, time: "14:00", hours: 2, capacity: 12, joined: 12, publishedDaysAgo: 12 },
  { key: "few", by: "misaki", title: "はじめての転職相談会", category: 6, tags: ["キャリア", "初心者歓迎"], day: 8, time: "18:30", hours: 1.5, online: true, capacity: 10, joined: 8, main: ["ken"], publishedDaysAgo: 9 },
  { key: "docker", by: "sakura", title: "Docker でつくる開発環境", category: 4, tags: ["docker"], day: 10, time: "10:00", hours: 3, capacity: 25, joined: 9, publishedDaysAgo: 7 },
  { key: "closed", by: "misaki", title: "少人数の読書会「伝わる文章」", category: 7, tags: ["読書会"], day: 2, time: "11:00", hours: 2, deadlineInHours: -3, capacity: 8, joined: 5, publishedDaysAgo: 14 },
  { key: "midnight", by: "sakura", title: "真夜中のリリース見守り会", category: 4, tags: ["もくもく会"], day: 12, time: "00:00", hours: 1, online: true, capacity: 15, joined: 4, publishedDaysAgo: 5 },
  { key: "overnight", by: "misaki", title: "年末ハッカソン 夜の部", category: 1, tags: ["ハッカソン"], day: 5, time: "22:00", hours: 5, capacity: 20, joined: 11, publishedDaysAgo: 11 },
  { key: "python", by: "misaki", title: "Python でデータ分析 はじめの一歩", category: 3, tags: ["python", "初心者歓迎"], day: 14, time: "13:30", hours: 2.5, online: true, capacity: 40, joined: 16, publishedDaysAgo: 6 },
  { key: "sql", by: "sakura", title: "SQL のきほんを手で覚える会", category: 3, tags: ["sql"], day: 17, time: "19:30", hours: 1.5, online: true, capacity: 20, joined: 6, publishedDaysAgo: 4 },
  { key: "a11y", by: "misaki", title: "みんなに使いやすい Web のつくり方", category: 2, tags: ["アクセシビリティ"], day: 6, time: "19:00", hours: 2, capacity: 30, joined: 7, publishedDaysAgo: 8 },
  { key: "lt", by: "sakura", title: "React LT 大会", category: 2, tags: ["react", "lt"], day: 21, time: "18:00", hours: 2.5, capacity: 50, joined: 13, publishedDaysAgo: 3 },
  { key: "ai", by: "misaki", title: "生成 AI を仕事に生かす勉強会", category: 3, tags: ["ai"], day: 24, time: "15:00", hours: 2, online: true, capacity: 60, joined: 19, publishedDaysAgo: 2 },
  // 開催中
  { key: "ongoing", by: "misaki", title: "ポートフォリオ見せ合い会", category: 6, tags: ["キャリア"], day: 0, time: "", hours: 4, startsInHours: -1, capacity: 20, joined: 10, publishedDaysAgo: 15 },
  // 中止、下書き
  { key: "canceled", by: "sakura", title: "屋外の写真さんぽ", category: 8, tags: ["写真"], day: 9, time: "10:00", hours: 3, capacity: 15, joined: 3, main: ["ken"], status: "CANCELED", publishedDaysAgo: 13 },
  { key: "draft1", by: "sakura", title: "Git をチームで使う(準備中)", category: 1, tags: ["git"], day: 28, time: "13:00", hours: 2, capacity: 20, joined: 0, status: "DRAFT" },
  { key: "draft2", by: "sakura", title: "テストの書きはじめ方(準備中)", category: 1, tags: ["テスト"], day: 35, time: "13:00", hours: 2, online: true, capacity: 20, joined: 0, status: "DRAFT" },
  // 終了
  { key: "ended1", by: "sakura", title: "HTML と CSS のきほん", category: 2, tags: ["html", "初心者歓迎"], day: -5, time: "13:00", hours: 3, capacity: 25, joined: 18, canceled: 2, main: ["ken"], publishedDaysAgo: 26 },
  { key: "ended2", by: "sakura", title: "JavaScript もくもく会", category: 1, tags: ["もくもく会"], day: -12, time: "19:00", hours: 2, online: true, capacity: 20, joined: 9, main: ["ken"], publishedDaysAgo: 30 },
  { key: "ended3", by: "misaki", title: "色の選び方ワークショップ", category: 5, tags: ["デザイン"], day: -19, time: "14:00", hours: 2, capacity: 16, joined: 14, publishedDaysAgo: 40 },
];

/** 主なイベントの説明。書いていないものは、題から作る */
const DESCRIPTIONS: Record<string, string> = {
  react: "はじめて React を触る人向けの勉強会です。\n小さなアプリを、手を動かしながら一緒に作ります。\n\n持ち物：パソコン、充電器",
  tomorrow: "それぞれの課題を持ち寄って、黙々と進める会です。最後に、今日やったことを一言ずつ話します。",
};

/** デモのデータを入れる前に空にする表。決まった値の表(categories)と、マイグレーションの記録は残す */
const KEEP_TABLES = ["_prisma_migrations", "categories"];

/** デモのデータを入れる。前のデモのデータは消すので、何回流しても同じ数になる */
export async function seedDemo(prisma: PrismaClient, passwordHash: string, now = new Date()): Promise<{ users: number; events: number; registrations: number }> {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
      const names = rows.map((row) => row.tablename).filter((name) => !KEEP_TABLES.includes(name));
      await tx.$executeRawUnsafe(`TRUNCATE ${names.map((name) => `"${name}"`).join(", ")} RESTART IDENTITY`);

      const users = await insertUsers(tx, passwordHash);
      const eventIds = new Map<string, bigint>();
      for (const event of EVENTS) eventIds.set(event.key, await insertEvent(tx, event, users, now));
      await insertCommunication(tx, users, eventIds, now);
      await insertNotifications(tx, users, eventIds, now);
      return { users: await tx.user.count(), events: await tx.event.count(), registrations: await tx.registration.count() };
    },
    { timeout: 60_000 },
  );
}

type Tx = Prisma.TransactionClient;
type Users = { main: Record<Main, bigint>; extras: bigint[] };

async function insertUsers(tx: Tx, passwordHash: string): Promise<Users> {
  const main = {} as Record<Main, bigint>;
  for (const key of Object.keys(DEMO_USERS) as Main[]) {
    main[key] = (await tx.user.create({ data: { ...DEMO_USERS[key], passwordHash } })).id;
  }
  const extras = await tx.user.createManyAndReturn({
    data: EXTRA_NAMES.map((displayName, i) => ({ email: `demo-guest${i + 1}@example.com`, displayName, passwordHash })),
    select: { id: true },
  });
  return { main, extras: extras.map((user) => user.id) };
}

/** 今日から day 日後の、日本時間の time("13:00")の日時 */
function jstAt(now: Date, day: number, time: string): Date {
  const date = new Date(now.getTime() + JST_OFFSET + day * DAY).toISOString().slice(0, 10);
  return new Date(`${date}T${time}:00+09:00`);
}

async function insertEvent(tx: Tx, e: DemoEvent, users: Users, now: Date): Promise<bigint> {
  // 開催中のイベントは、15分きざみに切り捨てて、画面で選べる時刻にそろえる
  const startsAt =
    e.startsInHours === undefined
      ? jstAt(now, e.day, e.time)
      : new Date(Math.floor((now.getTime() + e.startsInHours * HOUR) / (15 * MINUTE)) * 15 * MINUTE);
  const deadlineAt = e.deadlineInHours === undefined ? startsAt : new Date(now.getTime() + e.deadlineInHours * HOUR);
  const publishedAt = e.publishedDaysAgo === undefined ? null : new Date(now.getTime() - e.publishedDaysAgo * DAY);
  const createdAt = publishedAt ?? new Date(now.getTime() - DAY);

  const main = (e.main ?? []).map((key) => users.main[key]);
  const people = [...main, ...users.extras.slice(0, e.joined)];
  const canceled = users.extras.slice(e.joined, e.joined + (e.canceled ?? 0));
  if (people.length > e.capacity || canceled.length < (e.canceled ?? 0)) throw new Error(`デモのデータの人数が合いません：${e.title}`);

  const event = await tx.event.create({
    data: {
      organizerId: users.main[e.by],
      categoryId: e.category,
      title: e.title,
      description: DESCRIPTIONS[e.key] ?? `「${e.title}」です。\nはじめての方も、お一人での参加も歓迎します。`,
      status: e.status ?? "PUBLISHED",
      format: e.online ? "ONLINE" : "VENUE",
      venue: e.online ? null : "渋谷デモビル 5F",
      onlineUrl: e.online ? "https://meet.example.com/demo-room" : null,
      startsAt,
      endsAt: new Date(startsAt.getTime() + e.hours * HOUR),
      deadlineAt,
      capacity: e.capacity,
      registeredCount: people.length,
      publishedAt,
      canceledAt: e.status === "CANCELED" ? new Date(now.getTime() - 2 * DAY) : null,
      createdAt,
      tags: { create: e.tags.map((name) => ({ tag: { connectOrCreate: { where: { name }, create: { name } } } })) },
    },
  });

  // 申し込んだ日時は、公開してから締め切り(まだなら今、中止なら中止の前)までに散らす。
  // 日ごとの申込数のグラフが、何日にもわたって増えたり減ったりするように、並びを決まった式でずらす
  const from = createdAt.getTime() + HOUR;
  const end = Math.min(now.getTime() - HOUR, deadlineAt.getTime(), e.status === "CANCELED" ? now.getTime() - 3 * DAY : Infinity);
  const at = (i: number) => new Date(from + (end - from) * (((i * 37) % 100) / 100) ** 1.3);
  await tx.registration.createMany({
    data: [
      // グラフは「初めて申し込んだ日」(createdAt)で数えるので、申し込んだ日時と同じにする
      ...people.map((userId, i) => ({ eventId: event.id, userId, status: "REGISTERED" as const, registeredAt: at(i), createdAt: at(i) })),
      ...canceled.map((userId, i) => {
        const registeredAt = at(people.length + i);
        return { eventId: event.id, userId, status: "CANCELED" as const, registeredAt, createdAt: registeredAt, canceledAt: new Date((registeredAt.getTime() + end) / 2) };
      }),
    ],
  });
  return event.id;
}

/** 質問、お知らせ、問い合わせ、アンケート */
async function insertCommunication(tx: Tx, users: Users, events: Map<string, bigint>, now: Date): Promise<void> {
  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);
  const id = (key: string) => events.get(key)!;

  await tx.question.createMany({
    data: [
      { eventId: id("react"), userId: users.extras[0], body: "プログラミングがはじめてでも参加できますか？", answer: "はい。文字の入力ができれば大丈夫です。", answeredAt: ago(70), createdAt: ago(75) },
      { eventId: id("react"), userId: users.extras[3], body: "途中からの参加はできますか？", answer: "できます。受付で声をかけてください。", answeredAt: ago(40), createdAt: ago(46) },
    ],
  });
  await tx.announcement.create({
    data: { eventId: id("tomorrow"), title: "当日の流れ", body: "開始の5分前から入れます。\n参加用の URL は、イベントの画面にあります。", recipientCount: 9, createdAt: ago(20) },
  });

  const inquiry = await tx.inquiry.create({
    data: { userId: users.main.ken, category: "REQUEST", subject: "カレンダーの使い方", body: "自分の予定だけを見る方法はありますか？", status: "CLOSED", createdAt: ago(100), authorReadAt: now },
  });
  await tx.inquiryReply.create({
    data: { inquiryId: inquiry.id, userId: users.main.operator, fromOperator: true, body: "カレンダーの上の「自分の予定」を押すと、切り替わります。", createdAt: ago(90) },
  });
  await tx.inquiry.create({
    data: { userId: users.extras[5], category: "OTHER", subject: "領収書について", body: "参加費の領収書はもらえますか？", createdAt: ago(8), authorReadAt: ago(8) },
  });

  const comments = ["手を動かしながら学べて、分かりやすかったです。", "質問しやすい雰囲気でした。", null, "もう少し時間がほしかったです。", "次の回も参加したいです。", null, null, "資料があとから見られて助かりました。"];
  const ratings = [5, 5, 4, 3, 5, 4, 4, 5];
  await tx.eventFeedback.createMany({
    data: ratings.map((rating, i) => ({ eventId: id("ended1"), userId: users.extras[i], rating, comment: comments[i], createdAt: ago(90 - i * 9) })),
  });
}

/** 主な利用者の通知。未読と既読を混ぜる */
async function insertNotifications(tx: Tx, users: Users, events: Map<string, bigint>, now: Date): Promise<void> {
  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);
  const title = (key: string) => EVENTS.find((event) => event.key === key)!.title;
  const about = (key: string) => ({ eventId: events.get(key)!, eventTitle: title(key) });
  await tx.notification.createMany({
    data: [
      { userId: users.main.ken, type: "REGISTRATION_CONFIRMED", ...about("tomorrow"), createdAt: ago(150), readAt: ago(149) },
      { userId: users.main.ken, type: "EVENT_CANCELED", ...about("canceled"), createdAt: ago(48), readAt: ago(40) },
      { userId: users.main.ken, type: "ANNOUNCEMENT", actorId: users.main.sakura, ...about("tomorrow"), createdAt: ago(20), readAt: ago(18) },
      { userId: users.main.sakura, type: "QUESTION_POSTED", actorId: users.extras[3], ...about("react"), createdAt: ago(46), readAt: ago(41) },
      { userId: users.main.sakura, type: "NEW_REGISTRATION", actorId: users.extras[2], ...about("react"), createdAt: ago(30), readAt: ago(29) },
    ],
  });
}
