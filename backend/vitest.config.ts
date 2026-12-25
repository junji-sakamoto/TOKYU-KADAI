import { defineConfig } from "vitest/config";

// 単体テスト（npm test）。データベースは使わない（docs/テスト設計/00_方針.md 1章）
export default defineConfig({
  test: {
    include: ["src/**/*.spec.ts", "scripts/**/*.spec.ts"],
  },
});
