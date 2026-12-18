import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { Env } from "./env.js";

/** 確かめ済みの環境変数を受け取る印。`@Inject(APP_ENV) env: Env` で使う */
export const APP_ENV = Symbol("APP_ENV");

/**
 * 確かめ済みの環境変数（env.ts）を、アプリのどこからでも使えるように配る。
 * 本番は main.ts が、テストは test/support/test-app.ts が、値を渡す
 */
@Global()
@Module({})
export class EnvModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: EnvModule,
      providers: [{ provide: APP_ENV, useValue: env }],
      exports: [APP_ENV],
    };
  }
}
