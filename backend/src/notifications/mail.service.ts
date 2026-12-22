import { Inject, Injectable, Logger } from "@nestjs/common";
import { Resend } from "resend";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import type { MailContent } from "./mail-content.js";

/** 1通のメール。宛先のメールアドレスはログに出さず、ユーザーの ID を出す */
export type Mail = MailContent & { to: string; userId: bigint };

/**
 * メールを送る（docs/機能定義書/06_通知.md 4.3）。
 * MAIL_DRIVER が log なら送らずに、件名とユーザーの ID をログに出すだけ（手元と自動テスト）。resend なら Resend で送る。
 * 失敗しても投げない（もとの操作は取り消さない。要件定義書 5.5）。送れたかどうかを返す
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger("Mail");
  private readonly resend: Resend | null;

  constructor(@Inject(APP_ENV) private readonly env: Env) {
    this.resend = env.MAIL_DRIVER === "resend" && env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  }

  async send(mail: Mail): Promise<boolean> {
    if (!this.resend) {
      this.logger.log(`メール（送らずにログだけ）: ユーザー ${String(mail.userId)} へ「${mail.subject}」`);
      return true;
    }
    try {
      const { error } = await this.resend.emails.send({
        from: this.env.MAIL_FROM ?? "",
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
      });
      // Resend のエラーの文には宛先のメールアドレスが入ることがあるので、種類（name）だけを使う
      if (error) throw new MailError(error.name);
      this.logger.log(`メールを送った: ユーザー ${String(mail.userId)} へ「${mail.subject}」`);
      return true;
    } catch (error) {
      // 宛先のメールアドレスは出さない。文（message）ではなく、エラーの種類だけを出す
      const reason = error instanceof MailError ? error.message : error instanceof Error ? error.name : "unknown";
      this.logger.error(`メールを送れなかった: ユーザー ${String(mail.userId)} へ「${mail.subject}」（${reason}）`);
      return false;
    }
  }
}

/** Resend が返したエラーの種類 */
class MailError extends Error {}
