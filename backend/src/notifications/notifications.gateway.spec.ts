// リアルタイムの接続で Cookie を読む（docs/テスト設計/02_サービス.md 段階6 NS-10）
import { describe, expect, it } from "vitest";
import { readCookie } from "./notifications.gateway.js";

describe("Cookie を読む", () => {
  it.each<[string | undefined, string | null]>([
    ["access_token=abc", "abc"],
    ["refresh_token=x; access_token=a%3Db ; other=1", "a=b"],
    ["my_access_token=zzz", null],
    ["access_token=%E0%A4%A", null],
    [undefined, null],
    ["", null],
  ])("%s → %s", (header, expected) => {
    expect(readCookie(header, "access_token")).toBe(expected);
  });
});
