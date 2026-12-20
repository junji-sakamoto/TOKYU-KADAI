-- 段階2：イベント、カテゴリ、タグ、申し込みの表（docs/データ設計.md 2.4〜2.8）。
-- 申し込みの表は、参加者数・申し込んでいるか・参加用の URL の見せ分け・削除の判断に要るので、表だけを段階2で作る（申し込みの操作は段階4）

-- CreateEnum
CREATE TYPE "event_status" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELED');

-- CreateEnum
CREATE TYPE "event_format" AS ENUM ('VENUE', 'ONLINE');

-- CreateEnum
CREATE TYPE "registration_status" AS ENUM ('REGISTERED', 'CANCELED');

-- CreateTable
CREATE TABLE "categories" (
    "id" INTEGER NOT NULL,
    "name" VARCHAR(30) NOT NULL,
    "slug" VARCHAR(30) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" BIGSERIAL NOT NULL,
    "organizer_id" BIGINT NOT NULL,
    "category_id" INTEGER NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "event_status" NOT NULL,
    "format" "event_format" NOT NULL,
    "venue" VARCHAR(200),
    "online_url" VARCHAR(500),
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "registered_count" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(3),
    "canceled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_tags" (
    "event_id" BIGINT NOT NULL,
    "tag_id" BIGINT NOT NULL,

    CONSTRAINT "event_tags_pkey" PRIMARY KEY ("event_id","tag_id")
);

-- CreateTable
CREATE TABLE "registrations" (
    "id" BIGSERIAL NOT NULL,
    "event_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "status" "registration_status" NOT NULL,
    "registered_at" TIMESTAMPTZ(3) NOT NULL,
    "canceled_at" TIMESTAMPTZ(3),
    "reminder_sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "tags_name_key" ON "tags"("name");

-- CreateIndex
CREATE INDEX "events_status_starts_at_id_idx" ON "events"("status", "starts_at", "id");

-- CreateIndex
CREATE INDEX "events_status_created_at_id_idx" ON "events"("status", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "events_status_registered_count_id_idx" ON "events"("status", "registered_count" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "events_organizer_id_starts_at_id_idx" ON "events"("organizer_id", "starts_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "events_category_id_idx" ON "events"("category_id");

-- CreateIndex
CREATE INDEX "event_tags_tag_id_event_id_idx" ON "event_tags"("tag_id", "event_id");

-- CreateIndex
CREATE INDEX "registrations_user_id_status_idx" ON "registrations"("user_id", "status");

-- CreateIndex
CREATE INDEX "registrations_event_id_status_registered_at_idx" ON "registrations"("event_id", "status", "registered_at");

-- CreateIndex
CREATE UNIQUE INDEX "registrations_event_id_user_id_key" ON "registrations"("event_id", "user_id");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_fkey" FOREIGN KEY ("organizer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CHECK 制約（docs/データ設計.md 2.6、2.8）。サーバーの処理に誤りがあっても、データベースが最後に守る
ALTER TABLE "events"
  ADD CONSTRAINT "events_capacity_check" CHECK ("capacity" BETWEEN 1 AND 1000),
  ADD CONSTRAINT "events_registered_count_check" CHECK ("registered_count" >= 0 AND "registered_count" <= "capacity"),
  ADD CONSTRAINT "events_ends_after_starts_check" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "events_period_check" CHECK ("ends_at" <= "starts_at" + INTERVAL '7 days'),
  ADD CONSTRAINT "events_deadline_check" CHECK ("deadline_at" <= "starts_at"),
  ADD CONSTRAINT "events_venue_check" CHECK ("format" <> 'VENUE' OR "venue" IS NOT NULL),
  ADD CONSTRAINT "events_online_url_check" CHECK ("format" <> 'ONLINE' OR "online_url" IS NOT NULL),
  ADD CONSTRAINT "events_canceled_at_check" CHECK (("status" = 'CANCELED') = ("canceled_at" IS NOT NULL)),
  ADD CONSTRAINT "events_published_at_check" CHECK ("status" = 'DRAFT' OR "published_at" IS NOT NULL);

ALTER TABLE "registrations"
  ADD CONSTRAINT "registrations_canceled_at_check" CHECK (("status" = 'CANCELED') = ("canceled_at" IS NOT NULL));

-- カテゴリ（docs/データ設計.md 2.4）。画面からは足せない決まった値なので、手元・テスト・公開先のどこでも同じになるよう、
-- シードではなくマイグレーションで入れる
INSERT INTO "categories" ("id", "slug", "name", "sort_order") VALUES
  (1, 'programming', 'プログラミング', 1),
  (2, 'web', 'Web 開発', 2),
  (3, 'data-ai', 'データ・AI', 3),
  (4, 'infra', 'インフラ・クラウド', 4),
  (5, 'design', 'デザイン', 5),
  (6, 'career', 'キャリア', 6),
  (7, 'business', 'ビジネス', 7),
  (8, 'other', 'その他', 8);

-- 行ごとの読み書きの制限（RLS）を有効にする。許可のルールは作らない（docs/データ設計.md 2.1）
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registrations" ENABLE ROW LEVEL SECURITY;
