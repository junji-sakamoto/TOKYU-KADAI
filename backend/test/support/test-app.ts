import { fileURLToPath } from "node:url";
import { ConsoleLogger, Module, type Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/common/configure-app.js";

/** 小さな見本の画面（index.html と assets/）。画面の配信を確かめる（03 窓口 SV） */
export const FIXTURE_FRONTEND_DIR = fileURLToPath(new URL("../fixtures/frontend", import.meta.url));

/** ログを画面に出さず、1行ずつためておく書き手。中身をテストで確かめる */
export class CapturingLogger extends ConsoleLogger {
  readonly lines: string[] = [];

  override log(message: unknown, ...rest: unknown[]): void {
    this.lines.push([message, ...rest].map(String).join(" "));
  }
  override error(message: unknown, ...rest: unknown[]): void {
    this.lines.push([message, ...rest].map(String).join(" "));
  }
  override warn(message: unknown, ...rest: unknown[]): void {
    this.lines.push([message, ...rest].map(String).join(" "));
  }
}

/**
 * テストのログの置き場所。NestJS のログの書き手はアプリ全体で1つを共有する作りなので、
 * アプリを2つ作っても、ログは1か所にまとめる（行はエラー番号などで探す）
 */
export const testLogs = new CapturingLogger();

/**
 * 窓口のテスト用に、本番と同じ組み立て（NestFactory、AppModule.forRoot、configureApp）でアプリを作る。
 * Test.createTestingModule は使わない：部品を準備する時点で Express のアプリがまだなく、
 * 画面の配信（ServeStaticModule）が何もしない形で用意されてしまうため
 * @param options.extraControllers テストだけで使う窓口（わざとエラーを投げて、共通の仕組みを確かめる）
 * @param options.databaseUrl つなぐ先を変えるとき（データベースが止まった場面を作る。HC-02〜04）
 */
export async function createTestApp(
  options: { extraControllers?: Type[]; databaseUrl?: string; frontendDir?: string } = {},
) {
  @Module({
    imports: [AppModule.forRoot({ frontendDir: options.frontendDir ?? FIXTURE_FRONTEND_DIR })],
    controllers: options.extraControllers ?? [],
  })
  class TestRootModule {}

  const original = process.env.DATABASE_URL;
  if (options.databaseUrl) process.env.DATABASE_URL = options.databaseUrl;
  try {
    const app = await NestFactory.create<NestExpressApplication>(TestRootModule, {
      bodyParser: false,
      logger: testLogs,
    });
    configureApp(app, { log: (line) => testLogs.lines.push(line) });
    await app.init();
    return { app, logger: testLogs, server: app.getHttpServer() };
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  }
}
