import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";

/** 参加者の1行。メールアドレスは取り出さない（機能定義書 05 2章） */
export type ParticipantRow = {
  status: "REGISTERED" | "CANCELED";
  registeredAt: Date;
  canceledAt: Date | null;
  user: { id: bigint; displayName: string };
};

/** 参加者の一覧と、日ごとの申込数の読み出し（機能定義書 05 4.2、4.4。観点表 01 OGR） */
@Injectable()
export class OrganizerRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * そのイベントの申し込みの行を、すべて返す（1つのイベントは最大1000人なので、ページに分けない。機能定義書 05 4.2）。
   * 申し込み中は申し込んだ順、キャンセルはキャンセルした順にするので、両方の時刻で並べてから分ける
   */
  async participants(eventId: bigint): Promise<{ registered: ParticipantRow[]; canceled: ParticipantRow[] }> {
    const rows = await this.prisma.registration.findMany({
      where: { eventId },
      select: {
        status: true,
        registeredAt: true,
        canceledAt: true,
        user: { select: { id: true, displayName: true } },
      },
      orderBy: [{ registeredAt: "asc" }, { id: "asc" }],
    });
    const canceled = rows.filter((row) => row.status === "CANCELED");
    // キャンセル済みの行には、いつも canceled_at が入っている（データ設計 2.8）
    canceled.sort((a, b) => (a.canceledAt?.getTime() ?? 0) - (b.canceledAt?.getTime() ?? 0));
    return { registered: rows.filter((row) => row.status === "REGISTERED"), canceled };
  }

  /** キャンセル数（データ設計 4.7） */
  canceledCount(eventId: bigint): Promise<number> {
    return this.prisma.registration.count({ where: { eventId, status: "CANCELED" } });
  }

  /**
   * 日ごとの申込数（データ設計 4.7）。日付は日本時間でまとめる。
   * 数えるのは「初めて申し込んだ日」（created_at）なので、キャンセルしてもう一度申し込んだ人も1回だけ
   */
  async dailyCounts(eventId: bigint): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<{ day: string; count: number }[]>`
      SELECT to_char(r.created_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD') AS day, count(*)::int AS count
      FROM registrations r
      WHERE r.event_id = ${eventId}
      GROUP BY day
      ORDER BY day`;
    return new Map(rows.map((row) => [row.day, row.count]));
  }
}
