import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";

/** どのモジュールからもデータベースを使えるようにする */
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
