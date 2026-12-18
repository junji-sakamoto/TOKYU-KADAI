import { Injectable } from "@nestjs/common";
import { Prisma, type User } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";

export type { User };

/** 作ろうとしたメールアドレスが、もう使われていた */
export const DUPLICATE_EMAIL = "duplicate" as const;

/** ユーザーの読み書き（docs/データ設計.md 2.2。観点表 01 UR） */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * ユーザーを作る。メールアドレスは、呼ぶ側で小文字にそろえておく。
   * 重なったときは、データベースの「重ならない」制約で止まるので、同時に作っても1人だけになる（UR-03）
   */
  async create(data: { email: string; passwordHash: string; displayName: string }): Promise<User | typeof DUPLICATE_EMAIL> {
    try {
      return await this.prisma.user.create({ data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return DUPLICATE_EMAIL;
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: bigint): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** 表示名と自己紹介を直す。いなければ null */
  async updateProfile(id: bigint, data: { displayName: string; bio: string | null }): Promise<User | null> {
    const { count } = await this.prisma.user.updateMany({ where: { id }, data });
    return count === 0 ? null : this.findById(id);
  }
}
