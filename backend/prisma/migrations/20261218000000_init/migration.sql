-- 最初のマイグレーション（段階0）。アプリの表はまだない。
-- キーワード検索で使う、文字を3文字ずつに区切って調べる仕組み（docs/データ設計.md 4.5）。
-- 手元の PostgreSQL にも Supabase にも入っている。重ねて流しても失敗しない
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- これから表を足すときは、同じマイグレーションで次を書く（docs/データ設計.md 2.1）:
--   ALTER TABLE "表の名前" ENABLE ROW LEVEL SECURITY;
-- 許可のルール（POLICY）は作らない。Supabase が自動で用意する窓口から、表を読まれないようにするため
