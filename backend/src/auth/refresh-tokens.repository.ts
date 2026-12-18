import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

/** リフレッシュトークンを「使う」の結果 */
export type UseResult =
  | { status: "ok"; userId: bigint; familyId: string }
  /** 使用済みのトークンがもう一度来た（盗まれたとみなし、family ごと消す） */
  | { status: "reused"; familyId: string }
  /** 知らない、または期限切れ */
  | { status: "invalid" };

/**
 * リフレッシュトークンの読み書き（docs/データ設計.md 2.3。観点表 01 RT）。
 * トークンそのものは保存せず、SHA-256 のハッシュだけを扱う
 */
@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  async save(data: { userId: bigint; tokenHash: string; familyId: string; expiresAt: Date }): Promise<void> {
    await this.prisma.refreshToken.create({ data });
  }

  /**
   * トークンを「使った」にする。used_at が空で、期限の前のものだけを1つの UPDATE で変えるので、
   * 同時に2回使われても、成功するのは1回だけ（RT-02）
   */
  async use(tokenHash: string, now: Date): Promise<UseResult> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (count === 1 && row) return { status: "ok", userId: row.userId, familyId: row.familyId };
    // 期限の切れたトークンは、使用済みでも「知らない」と同じに扱う
    if (row?.usedAt && row.expiresAt > now) return { status: "reused", familyId: row.familyId };
    return { status: "invalid" };
  }

  /** トークンの family を返す（ログアウトで使う）。なければ null */
  async familyOf(tokenHash: string): Promise<string | null> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash }, select: { familyId: true } });
    return row?.familyId ?? null;
  }

  /** 同じ family（1回のログインで始まったまとまり）のトークンを、すべて消す。ほかの端末のログインは残る */
  async deleteFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { familyId } });
  }

  /** その人の、期限の切れた行を消す（トークンを出すときに呼ぶ） */
  async deleteExpired(userId: bigint, now: Date): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  }
}
