import { Controller, Get, Logger } from "@nestjs/common";
import { Public } from "../auth/public.decorator.js";
import { ApiError } from "../common/api-error.js";
import { PrismaService } from "../prisma/prisma.service.js";

/**
 * 動いているかの確認（docs/非機能要件.md 4章。受け入れ条件 AC-0-2）。Render がこれで確かめる。
 * ログインしなくても呼べる（docs/機能定義書/01_新規登録とログイン.md 4.6）
 */
@Controller("health")
export class HealthController {
  private readonly logger = new Logger("Health");

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: "ok" }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok" };
    } catch (cause) {
      const error = new ApiError(
        503,
        "SERVICE_UNAVAILABLE",
        "サーバーの準備ができていません。時間をおいてもう一度お試しください",
      );
      // 接続先などが漏れないよう、中身はログにだけ出す
      this.logger.error(
        `errorId=${error.errorId} データベースにつながりません`,
        cause instanceof Error ? cause.stack : String(cause),
      );
      throw error;
    }
  }
}
