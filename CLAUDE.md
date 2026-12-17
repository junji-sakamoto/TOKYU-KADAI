# イベント予約プラットフォーム(tokytu-kadai)

スクールの最終課題。勉強会・セミナーを作り、参加を申し込めるアプリ。利用者は開発がほぼ初めてなので、説明は日本語で、専門用語には短い補足を付ける。

## 最初に読むもの

- 何を作るか: docs/要件定義書.md
- 設計: docs/機能一覧.md、docs/データ設計.md、docs/画面設計.md、docs/機能定義書/、docs/非機能要件.md
- 品質: docs/受け入れ条件.md、docs/テスト設計/
- 現在地と次の作業: docs/作業計画.md
- 文書の形は、これまでの課題 ../jyokyu-kadai/docs/ にそろえる

設計を変えたら、同じブランチで該当する文書も直す。

## フォルダ(段階0で作る予定)

- `frontend/`: 画面(React + Vite)
- `backend/`: APIと配信(NestJS、Prisma)。組み立てた画面も同じサーバーから配る
- `docker-compose.yml`: 手元のデータベース(PostgreSQL 17)
- `.github/workflows/`: 自動チェック、Claudeのレビュー、CodeQL、リマインダーの定時実行
- `render.yaml`: 公開先(Render)の設定

## ブランチ運用

1. `main` に直接コミットしない。`main` から作業ブランチを作る
   - 設計: `docs/内容`、実装: `feature/phase-N-内容`、仕組み: `chore/内容`
2. 実装と自動チェックの後、利用者に画面での確認を頼む
3. 了承を得てからコミット、プッシュし、プルリクエストを作る
4. GitHub Actionsの自動チェックとClaudeのレビューの結果を確認し、必要な指摘を直す
5. マージは利用者が行う

## テストと品質

- 機能を1つ作るたびにテストも書く
- ログイン、権限、入力の検証、定員(同時の申し込み)、日時(UTCで保存・日本時間で表示)は必ずテストする。権限は「断られること」を確かめる
- 完了前に、`backend` と `frontend` の両方で `npm run lint`、`npm run typecheck`、`npm test`、`npm run build` を通し、`frontend` で `npm run test:e2e` を通す

## 公開の範囲

- GitHubのリポジトリは公開(講師が見る)。アプリは本人と受講生だけが使う
- 新規登録には招待コードが要る。Renderはふだん止め(Suspend)、デモや確かめのときだけ動かす
- 秘密の値(接続先、APIキー、招待コード、デモのパスワード、公開URL)は、コード、ログ、文書に書かない

## README

- 完成時、機能ごとにGIF(画面の中で動く)とMP4のリンク、テロップの表を載せる。形は RaiseChat の docs/10-demo.md にそろえる
- ライブラリを追加、更新したら、README の「使う技術」と要件定義書 6章の版も直す
