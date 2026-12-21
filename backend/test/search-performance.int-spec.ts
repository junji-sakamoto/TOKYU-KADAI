// 探すの速さ（docs/要件定義書.md 5.5「20件を1秒以内」、docs/データ設計.md 4.5、docs/テスト設計/01_リポジトリ.md SR-09）。
// 使い捨てのデータベースに、公開中のイベントを5,000件（タグ付き）入れ、よく使う条件で
// EXPLAIN ANALYZE（データベースが実際に流した手順と時間）と、リポジトリの読み出しの時間を測る。
// 結果は、手順（索引を使ったか）と時間をコンソールに出す。データ設計 4.5 に書き写す
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventsRepository } from "../src/events/events.repository.js";
import { parseSearch } from "../src/events/search.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { truncateAll } from "./support/database.js";
import { insertUser } from "./support/events.js";

const EVENTS = 5_000;
const LIMIT_MS = 1_000;

let prisma: PrismaService;
let repo: EventsRepository;

beforeAll(async () => {
  prisma = new PrismaService();
  repo = new EventsRepository(prisma);
  await truncateAll(prisma);
  const organizer = await insertUser(prisma, "主催者");
  // SQL の generate_series で一度に入れる。タイトルと説明は、言葉の組み合わせを変えて、検索で当たる数をばらけさせる
  await prisma.$executeRaw`
    INSERT INTO events (organizer_id, category_id, title, description, status, format, venue,
                        starts_at, ends_at, deadline_at, capacity, registered_count, published_at, created_at, updated_at)
    SELECT ${organizer}, 1 + (i % 8),
           (ARRAY['React', 'Vue', 'TypeScript', 'Python', 'Go', 'Rust', 'SQL', 'Docker'])[1 + (i % 8)]
             || ' ' || (ARRAY['入門', '応用', 'ハンズオン', 'もくもく会', '読書会'])[1 + (i % 5)] || ' 第' || i || '回',
           repeat('勉強会の説明です。', 20) || ' キーワード' || (i % 50),
           'PUBLISHED', 'VENUE', '会場',
           now() + (i || ' hours')::interval, now() + (i || ' hours')::interval + interval '2 hours',
           now() + (i || ' hours')::interval, 50, i % 50, now(), now() - (i || ' minutes')::interval, now()
    FROM generate_series(1, ${EVENTS}) AS i`;
  await prisma.$executeRaw`INSERT INTO tags (name) VALUES ('react'), ('初心者') ON CONFLICT DO NOTHING`;
  await prisma.$executeRaw`
    INSERT INTO event_tags (event_id, tag_id)
    SELECT e.id, t.id FROM events e JOIN tags t ON (t.name = 'react' AND e.id % 8 = 1) OR (t.name = '初心者' AND e.id % 3 = 0)`;
  await prisma.$executeRawUnsafe("ANALYZE");
}, 120_000);

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

/** EXPLAIN ANALYZE の手順の文字と、実行の時間（ミリ秒） */
async function explain(sql: string, ...params: unknown[]): Promise<{ plan: string; ms: number }> {
  const rows = await prisma.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, ...params);
  const plan = rows.map((r) => r["QUERY PLAN"]).join("\n");
  const ms = Number(/Execution Time: ([\d.]+) ms/.exec(plan)?.[1]);
  return { plan, ms };
}

describe(`探すの速さ（公開中 ${EVENTS}件）`, () => {
  // SR-09
  const keywordSql = `SELECT id FROM events
       WHERE status = 'PUBLISHED' AND ends_at > now()
         AND (title ILIKE $1 OR description ILIKE $1)
       ORDER BY starts_at, id LIMIT 21`;

  it("当たる件数が少ないキーワード（日本語を含む3文字以上）は、1秒以内。pg_trgm の GIN の索引でも探せる", async () => {
    // 「第4321回」は1件だけに当たる。5,000件では、表を全部読む（Seq Scan）ほうが速いとデータベースが判断することがある
    const natural = await explain(keywordSql, "%第4321回%");
    console.log(`キーワード「第4321回」: ${natural.ms} ms\n${natural.plan}`);
    expect(natural.ms).toBeLessThan(LIMIT_MS);

    // 表を全部読む手順を止めると、タイトルの GIN の索引で探す（件数が増えたときに、データベースが選べる）。
    // 索引は、データベースの文字の設定（en_US.utf8 など）で、日本語も3文字ずつに区切れるときに働く。
    // 説明も合わせた条件（OR）では、試しのデータの説明が全部同じ文なので、データベースは別の索引を選ぶ
    const indexed = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL enable_seqscan = off");
      const rows = await tx.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(
        "EXPLAIN ANALYZE SELECT id FROM events WHERE title ILIKE $1",
        "%第4321回%",
      );
      return rows.map((r) => r["QUERY PLAN"]).join("\n");
    });
    console.log(`タイトルの索引を使ったとき:\n${indexed}`);
    expect(indexed).toMatch(/Bitmap Index Scan on events_title_trgm_idx/);
  });

  it("当たる件数が多いキーワードは、開始の順の索引で先頭から読み、21件見つけたら止める。1秒以内", async () => {
    // 8件に1件が当たる。データベースは、開始の順に読みながら当たるものを拾うほうが速いと判断する
    const { plan, ms } = await explain(keywordSql, "%TypeScript%");
    console.log(`キーワード「TypeScript」: ${ms} ms\n${plan}`);
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it.each([
    ["条件なし", {}],
    ["キーワード2つ", { q: "React 入門" }],
    ["1文字のキーワード（索引を使えない）", { q: "第" }],
    ["タグ2つ＋空きあり", { tag: ["react", "初心者"], available: "1" }],
    ["カテゴリ＋日付の範囲＋申込の多い順", { category: "programming", from: "2026-01-01", to: "2099-12-31", sort: "popular" }],
    ["新しく作られた順", { sort: "new" }],
  ])("%s：20件（主催者・カテゴリ・タグ付き）を1秒以内に読む", async (label, query) => {
    const search = parseSearch(query);
    const started = performance.now();
    const page = await repo.listPublished(new Date(), search, null);
    const ms = performance.now() - started;
    console.log(`${label}: ${ms.toFixed(1)} ms（${page.rows.length}件）`);
    expect(page.rows.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
