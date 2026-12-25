# backend（サーバー）

イベント予約管理アプリのサーバー。NestJS 12、Prisma 7、PostgreSQL 17 で作る（[技術スタック](../docs/技術スタック.md)）。組み立てた画面（`../frontend/dist`）も、同じサーバーから配る。

接続先などは、リポジトリの一番上の `.env` から読む（`../.env.example` を写して作る）。起動のときに、すべての値を確かめ、足りなければ理由を出して止まる（`src/common/env.ts`）。

## コマンド

| コマンド | すること |
| --- | --- |
| `npm run dev` | 開発用に起動する。ファイルを直すと起動し直す。http://localhost:3000/api/health |
| `npm run build` | 組み立てる（`dist/`） |
| `npm start` | 組み立てたものを起動する（公開先と同じ形） |
| `npm run db:deploy` | 表を最新にする（マイグレーションを流す） |
| `npm run seed:demo` | デモのデータを、別のデータベース（`tokytukadai_demo`）に入れる。`.env` に `DEMO_PASSWORD` が要る（[データ設計](../docs/データ設計.md) 5章） |
| `npm run start:demo` | デモのデータで起動する（先に `seed:demo` と、`frontend` の `npm run build`） |
| `npm run db:migrate` | `prisma/schema.prisma` を直したあと、新しいマイグレーションを作る |
| `npm run lint` | 書き方の点検（警告も失敗にする） |
| `npm run typecheck` | 型の点検 |
| `npm test` | 単体テスト（`src/`、`scripts/` の `*.spec.ts`）。データベースは要らない |
| `npm run test:int` | 結合テスト（`**/*.int-spec.ts`）。Docker で使い捨ての PostgreSQL を立ち上げて流す。手元のデータベースには触らない |

## フォルダ

| 場所 | 中身 |
| --- | --- |
| `src/main.ts` | 起動。`.env` を読み、値を確かめてから待ち受ける |
| `src/app.module.ts` | 全体の組み立て。画面の配信もここ |
| `src/common/` | 共通の仕組み：環境変数のチェック、エラーの形（`api-error.*`）、ログ（`logging/`） |
| `src/health/` | `GET /api/health`（データベースにつながれば 200、つながらなければ 503） |
| `src/prisma/` | データベースとのやり取り |
| `src/generated/` | Prisma が作るコード（Git に入れない。`npm install` で作られる） |
| `prisma/` | 表の定義とマイグレーション。表を足したら RLS も有効にする（[データ設計](../docs/データ設計.md) 2.1） |
| `scripts/` | デモのデータを作る部品（`demo/`）、テストの起動 |
| `test/` | 結合テストと、その準備（`support/`） |

どのテストが何を確かめるかは、[テスト設計](../docs/テスト設計/00_方針.md)の観点表（01〜03）にある。テストの中にも、観点の番号（`HC-01` など）をコメントで書いている。
