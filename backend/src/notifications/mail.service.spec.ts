// メールを送る部品（docs/テスト設計/02_サービス.md MS、docs/機能定義書/06_通知.md 4.3）。
// Resend をまねにし、失敗しても投げないこと、ログに宛先のメールアドレスを出さないことを確かめる
import { Logger } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../common/env.js";
import { MailService } from "./mail.service.js";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn<(mail: unknown) => Promise<unknown>>() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMail };
  },
}));

const EMAIL = "secret-address@example.com";
const MAIL = { to: EMAIL, userId: 5n, subject: "【参加確定】React 入門", text: "本文" };
const RESEND = { MAIL_DRIVER: "resend", RESEND_API_KEY: "test-key", MAIL_FROM: "from@example.com" } as Env;

let logs: string[];
beforeEach(() => {
  logs = [];
  sendMail.mockReset();
  for (const method of ["log", "error"] as const) {
    vi.spyOn(Logger.prototype, method).mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(" ")));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("メールを送る", () => {
  // MS-01
  it("log なら送らず、件名とユーザーの ID だけをログに出す", async () => {
    expect(await new MailService({ MAIL_DRIVER: "log" } as Env).send(MAIL)).toBe(true);
    expect(sendMail).not.toHaveBeenCalled();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("ユーザー 5 へ「【参加確定】React 入門」");
    expect(logs[0]).not.toContain(EMAIL);
  });

  // MS-02
  it("resend なら、決めた送り元から、文字だけのメールを送る", async () => {
    sendMail.mockResolvedValue({ error: null });
    expect(await new MailService(RESEND).send(MAIL)).toBe(true);
    expect(sendMail).toHaveBeenCalledWith({ from: "from@example.com", to: EMAIL, subject: MAIL.subject, text: "本文" });
    expect(logs.join("\n")).not.toContain(EMAIL);
  });

  // MS-03
  it.each<[string, () => void, string]>([
    [
      "Resend が断った",
      () => sendMail.mockResolvedValue({ error: { name: "validation_error", message: `${EMAIL} には送れません` } }),
      "validation_error",
    ],
    ["通信に失敗した", () => sendMail.mockRejectedValue(new TypeError(`fetch failed: ${EMAIL}`)), "TypeError"],
  ])("%sときは投げずに false を返し、ログには種類だけを出す", async (_label, prepare, reason) => {
    prepare();
    expect(await new MailService(RESEND).send(MAIL)).toBe(false);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain(reason);
    expect(logs[0]).toContain("ユーザー 5");
    expect(logs[0]).not.toContain(EMAIL);
  });
});
