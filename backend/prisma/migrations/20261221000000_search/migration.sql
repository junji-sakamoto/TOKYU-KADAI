-- 段階3：キーワード検索の索引（docs/データ設計.md 4.5、docs/機能定義書/03_探す.md 4.1）。
-- pg_trgm（文字を3文字ずつに区切って調べる仕組み）は、段階0の init のマイグレーションで入れてある。
-- GIN の索引があると、ILIKE '%言葉%' でも、表を全部読まずに候補を絞れる（3文字以上の言葉のとき）

-- CreateIndex
CREATE INDEX "events_title_trgm_idx" ON "events" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "events_description_trgm_idx" ON "events" USING GIN ("description" gin_trgm_ops);
