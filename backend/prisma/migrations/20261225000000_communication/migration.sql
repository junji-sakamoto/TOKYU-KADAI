-- 段階8：やり取り（docs/データ設計.md 2.9〜2.14、3章。docs/機能定義書/08_やり取り.md）。
-- 質問、お知らせ、問い合わせと返信、アンケートの表を足し、通知を問い合わせにも使えるようにする。
-- CHECK 制約と RLS は Prisma の schema では書けないので、下のほうに手で書いた

-- CreateEnum
CREATE TYPE "inquiry_category" AS ENUM ('BUG', 'REQUEST', 'OTHER');

-- CreateEnum
CREATE TYPE "inquiry_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "inquiry_id" BIGINT,
ALTER COLUMN "event_id" DROP NOT NULL,
ALTER COLUMN "event_title" DROP NOT NULL;

-- CreateTable
CREATE TABLE "questions" (
    "id" BIGSERIAL NOT NULL,
    "event_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "answer" VARCHAR(1000),
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" BIGSERIAL NOT NULL,
    "event_id" BIGINT NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inquiries" (
    "id" BIGSERIAL NOT NULL,
    "user_id" BIGINT NOT NULL,
    "category" "inquiry_category" NOT NULL,
    "subject" VARCHAR(100) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "status" "inquiry_status" NOT NULL DEFAULT 'OPEN',
    "author_read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inquiry_replies" (
    "id" BIGSERIAL NOT NULL,
    "inquiry_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "from_operator" BOOLEAN NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inquiry_replies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_feedbacks" (
    "id" BIGSERIAL NOT NULL,
    "event_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "questions_event_id_created_at_id_idx" ON "questions"("event_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "announcements_event_id_created_at_idx" ON "announcements"("event_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inquiries_user_id_created_at_id_idx" ON "inquiries"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "inquiries_status_created_at_id_idx" ON "inquiries"("status", "created_at", "id");

-- CreateIndex
CREATE INDEX "inquiry_replies_inquiry_id_created_at_idx" ON "inquiry_replies"("inquiry_id", "created_at");

-- CreateIndex
CREATE INDEX "event_feedbacks_event_id_created_at_id_idx" ON "event_feedbacks"("event_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "event_feedbacks_event_id_user_id_key" ON "event_feedbacks"("event_id", "user_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiry_replies" ADD CONSTRAINT "inquiry_replies_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "inquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inquiry_replies" ADD CONSTRAINT "inquiry_replies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_feedbacks" ADD CONSTRAINT "event_feedbacks_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_feedbacks" ADD CONSTRAINT "event_feedbacks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CHECK（通知は、イベントの通知か、問い合わせの通知のどちらか一方。データ設計 2.9）
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_target_check" CHECK (("event_id" IS NOT NULL) <> ("inquiry_id" IS NOT NULL));
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_title_check" CHECK (("event_id" IS NULL) = ("event_title" IS NULL));

-- CHECK（答えと、答えた日時は、両方あるか両方ない）
ALTER TABLE "questions" ADD CONSTRAINT "questions_answer_check" CHECK (("answer" IS NULL) = ("answered_at" IS NULL));

-- CHECK（星は1〜5）
ALTER TABLE "event_feedbacks" ADD CONSTRAINT "event_feedbacks_rating_check" CHECK ("rating" BETWEEN 1 AND 5);

-- 表を足したら RLS も有効にする（docs/データ設計.md 2.1）
ALTER TABLE "questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inquiries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inquiry_replies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "event_feedbacks" ENABLE ROW LEVEL SECURITY;
