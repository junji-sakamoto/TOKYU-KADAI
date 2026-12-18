import { defineConfig } from "vitest/config";

// 結合テスト（npm run test:int）。使い捨ての PostgreSQL を Testcontainers で立ち上げてから流す。Docker が要る
// （docs/テスト設計/00_方針.md 1.1）
export default defineConfig({
  test: {
    include: ["src/**/*.int-spec.ts", "test/**/*.int-spec.ts"],
    globalSetup: ["./test/support/global-setup.ts"],
    // コンテナの立ち上げに時間がかかるので、長めに待つ
    hookTimeout: 180_000,
    testTimeout: 30_000,
    // テストどうしが同じデータベースを使うので、1つずつ流す
    fileParallelism: false,
  },
});
