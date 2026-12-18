import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { parseDatabaseEnv } from "../common/env.js";
import { PrismaClient } from "../generated/prisma/client.js";

/** データベースの操作。最初に使うときにつなぐ */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const { DATABASE_URL } = parseDatabaseEnv(process.env);
    super({
      adapter: new PrismaPg({
        connectionString: DATABASE_URL,
        // つながらないときに、長く待たせない（/api/health が 503 を返すまでの時間）
        connectionTimeoutMillis: 5000,
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
