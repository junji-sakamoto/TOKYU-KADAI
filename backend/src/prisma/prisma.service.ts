import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseConnection } from "../common/database-connection.js";
import { PrismaClient } from "../generated/prisma/client.js";

/** データベースの操作。最初に使うときにつなぐ */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        ...databaseConnection(process.env).app,
        // つながらないときに、長く待たせない（/api/health が 503 を返すまでの時間）
        connectionTimeoutMillis: 5000,
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
