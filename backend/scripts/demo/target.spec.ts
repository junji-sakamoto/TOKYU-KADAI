import { describe, expect, it } from "vitest";
import { assertDemoDatabase, demoDatabaseUrl, demoPassword } from "./target.js";

// 観点表 02 サービス DM-01〜04
describe("デモのデータの入れ先", () => {
  it("DM-01：ふだんの接続先を、同じ PostgreSQL の _demo のデータベースに替える", () => {
    expect(demoDatabaseUrl("postgresql://user:pw12345@localhost:5432/tokytukadai?schema=public")).toBe(
      "postgresql://user:pw12345@localhost:5432/tokytukadai_demo",
    );
  });

  it("DM-02：パソコンの外のデータベースは断り、接続先の文字をエラーに出さない", () => {
    for (const url of [
      "postgresql://user:secret-pw@db.example.com:5432/postgres",
      "postgresql://user:secret-pw@localhost.example.com:5432/x_demo",
    ]) {
      expect(() => demoDatabaseUrl(url)).toThrow(/パソコンの中/);
      expect(() => demoDatabaseUrl(url)).not.toThrow(/secret-pw|example/);
    }
    expect(() => assertDemoDatabase("postgresql://u:p@localhost:5432/x_demo?host=db.example.com")).toThrow(/パソコンの中/);
  });

  it("DM-03：名前が _demo で終わらないデータベースと、接続先がないときは断る", () => {
    expect(() => assertDemoDatabase("postgresql://u:p@localhost:5432/tokytukadai")).toThrow(/_demo/);
    expect(() => demoDatabaseUrl(undefined)).toThrow(/DATABASE_URL/);
  });

  it("DM-04：パスワードがない、短い、英字か数字がない、全角のときは断る", () => {
    for (const value of [undefined, "", "abc1234", "abcdefgh", "12345678", "ａｂｃ１２３４５"]) {
      expect(() => demoPassword(value)).toThrow(/DEMO_PASSWORD/);
    }
    expect(demoPassword("abcd1234")).toBe("abcd1234");
  });
});
