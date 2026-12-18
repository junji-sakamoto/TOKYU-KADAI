// E2E(本物のブラウザで、画面からサーバー・データベースまでを通して確かめる。docs/テスト設計/06_E2E.md)。
// 準備(使い捨てのデータベース、組み立て、サーバーの起動)は e2e/global-setup.ts が行う
import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL } from "./e2e/support/constants.ts";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // サーバーとデータベースは1つを共有するので、1つずつ順に流す
  workers: 1,
  fullyParallel: false,
  // 自動の点検(CI)では、たまたまの失敗を見分けるため1回だけやり直す
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_BASE_URL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
