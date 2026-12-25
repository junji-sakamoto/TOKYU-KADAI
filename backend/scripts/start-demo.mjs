// デモのデータでアプリを動かす(npm run start:demo)。先に npm run seed:demo と、frontend で npm run build をしておく。
// ふだんの .env のまま、つなぐ先だけをデモのデータベースに替え、http://localhost:3000 で画面も配る。止めるときは Ctrl + C
import { existsSync } from "node:fs";
import { DEMO_USERS } from "./demo/seed.ts";
import { demoDatabaseUrl } from "./demo/target.ts";

const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
process.env.DATABASE_URL = demoDatabaseUrl(process.env.DATABASE_URL);
process.env.OPERATOR_EMAILS = DEMO_USERS.operator.email;
process.env.ALLOWED_ORIGINS = `http://localhost:${process.env.PORT || 3000}`;
// デモの利用者のアドレスは架空のものなので、メールは送らない
process.env.MAIL_DRIVER = "log";
await import("../dist/main.js");
