-- 段階6：通知（docs/データ設計.md 2.9、3章。docs/機能定義書/06_通知.md）。
-- 問い合わせの通知に使う inquiry_id と、それに合わせた CHECK は、問い合わせの表ができる段階8で足す。
-- それまでは、どの通知もイベントの通知なので、event_id と event_title を必須にする

-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('REGISTRATION_CONFIRMED', 'NEW_REGISTRATION', 'REGISTRATION_CANCELED', 'EVENT_CANCELED', 'EVENT_UPDATED', 'REMINDER', 'QUESTION_POSTED', 'QUESTION_ANSWERED', 'ANNOUNCEMENT', 'INQUIRY_REPLIED');

-- CreateTable
CREATE TABLE "notifications" (
    "id" BIGSERIAL NOT NULL,
    "user_id" BIGINT NOT NULL,
    "event_id" BIGINT NOT NULL,
    "type" "notification_type" NOT NULL,
    "actor_id" BIGINT,
    "event_title" VARCHAR(100) NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex（通知の一覧。新しい順に、自分の通知だけを読む）
CREATE INDEX "notifications_user_id_created_at_id_idx" ON "notifications"("user_id", "created_at" DESC, "id" DESC);

-- 未読の数。読んでいない行だけの、部分的な索引（Prisma の schema では書けないので、ここに手で書く）
CREATE INDEX "notifications_unread_idx" ON "notifications"("user_id") WHERE "read_at" IS NULL;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey（イベントを消したら、通知も消える）
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 表を足したら RLS も有効にする（docs/データ設計.md 2.1）
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
