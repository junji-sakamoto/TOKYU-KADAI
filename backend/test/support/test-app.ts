import { fileURLToPath } from "node:url";
import { ConsoleLogger, Module, type Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/common/configure-app.js";
import { type Env, parseEnv } from "../../src/common/env.js";

/** テストの見本の招待コード（本物ではない） */
export const TEST_INVITE_CODE = "test-invite-code";

/** 許した送り元。データを変える頼みには、これを Origin に付ける（03 窓口 OR） */
export const TEST_ORIGIN = "http://localhost:5173";

/**
 * テストの環境変数。招待コードと鍵は見本の値にする。
 * 回数の制限は、ほかのテストのじゃまにならないよう大きくする（制限そのものは throttle.int-spec.ts で、決めた値で確かめる）
 */
export function testEnv(): Env {
  return parseEnv({
    ...process.env,
    INVITE_CODE: TEST_INVITE_CODE,
    JWT_SECRET: "test-jwt-secret-0123456789abcdefghij",
    ALLOWED_ORIGINS: TEST_ORIGIN,
    COOKIE_SECURE: "false",
    OPERATOR_EMAILS: "",
    THROTTLE_LOGIN_LIMIT: "10000",
    THROTTLE_REGISTER_LIMIT: "10000",
    ACCESS_TOKEN_TTL_SECONDS: "900",
  });
}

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
  options: { extraControllers?: Type[]; databaseUrl?: string; frontendDir?: string; env?: Partial<Env> } = {},
) {
  const env: Env = { ...testEnv(), ...options.env };
  @Module({
    imports: [AppModule.forRoot({ frontendDir: options.frontendDir ?? FIXTURE_FRONTEND_DIR, env })],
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
