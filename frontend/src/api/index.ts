// 画面からサーバーを呼ぶ関数(機能定義書 01〜08 の 7章の窓口)。画面はここから読む。
// 中身は、環境変数 VITE_API_MODE で入れ替わる(CR-004。vite.config.ts の別名 @api-impl)。
// - mock(書かないとき)：ブラウザの中のダミーを呼ぶ(mock-api.ts)
// - real：本物のサーバーを呼ぶ(real-api.ts)
import { api as impl } from "@api-impl";
import type { Api } from "./mock-api";

export const api: Api = impl;
