import { z } from "zod";

/**
 * 接続先の形の誤りを探し、直し方を返す。
 * 形が崩れたまま Prisma に渡すと、パスワードがデータベース名の一部としてログに出ることがある（RaiseChat から）。
 */
function findUrlMistake(value: string): string | null {
  const { username, password, pathname } = new URL(value);
  const database = pathname.slice(1);
  if (!username || !password || !database || /[/@]/.test(database)) {
    return "postgresql://ユーザー名:パスワード@接続先:5432/データベース名 の形にしてください";
  }
  return null;
}

const envSchema = z.object({
  // データベースの接続先（.env.example）
  DATABASE_URL: z
    .url({
      protocol: /^postgres(ql)?$/,
      error: "postgresql:// で始まる接続先を設定してください",
      abort: true,
    })
    .superRefine((value, context) => {
      const message = findUrlMistake(value);
      if (message) context.addIssue({ code: "custom", message });
    }),
  // データベースが本物かを確かめる証明書の場所。backend フォルダからの相対パスでもよい。
  // パソコンの外のデータベースには、これがないとつながない（database-connection.ts）
  DATABASE_CA_FILE: z.string().optional(),
  // 待ち受ける範囲。手元は自分のパソコンからだけ。公開先（Render）では 0.0.0.0（外からも受ける）
  HOST: z.string().min(1, "空にしないでください").default("127.0.0.1"),
  // 待ち受ける番地（docs/技術スタック.md 5章）
  PORT: z.coerce
    .number({ error: "1〜65535 の整数にしてください" })
    .int("1〜65535 の整数にしてください")
    .min(1, "1〜65535 の整数にしてください")
    .max(65535, "1〜65535 の整数にしてください")
    .default(3000),
  NODE_ENV: z
    .enum(["development", "test", "production"], {
      error: "development、test、production のどれかにしてください",
    })
    .default("development"),
  // 組み立てた画面の置き場所。backend フォルダからの相対パスでもよい。index.html がなければ画面を配らない
  FRONTEND_DIR: z.string().min(1, "空にしないでください").default("../frontend/dist"),

  // --- 段階1：ログイン（docs/機能定義書/01_新規登録とログイン.md） ---
  // 新規登録の招待コード。前後の空白は除いて使う（4.1）
  INVITE_CODE: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "招待コードを設定してください")),
  // アクセストークン（JWT）の署名の鍵。短い鍵は推測されやすいので、32文字以上にする（4.2）
  JWT_SECRET: z.string().min(32, "32文字以上の推測されにくい値にしてください"),
  // true なら Cookie に Secure を付ける（HTTPS でだけ送る）。手元は false、Render は true（4.2）
  COOKIE_SECURE: z
    .enum(["true", "false"], { error: "true か false にしてください" })
    .default("false")
    .transform((value) => value === "true"),
  // データを変える頼みを受け付ける送り元。コンマで区切る。末尾の / は取る（4.8）
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter((origin) => origin.length > 0),
    )
    .pipe(
      z
        .array(z.url({ protocol: /^https?$/, error: "http:// か https:// で始まる URL を、コンマで区切って書いてください" }))
        .min(1, "1つ以上書いてください"),
    ),
  // 運営者のメールアドレス。コンマで区切る。大文字・小文字を区別しないよう、小文字にそろえる（非機能要件 6章）
  OPERATOR_EMAILS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter((email) => email.length > 0),
    ),
  // 回数の制限の上限（4.3）。ログインは1分あたり、新規登録は1時間あたり
  THROTTLE_LOGIN_LIMIT: positiveInt().default(10),
  THROTTLE_REGISTER_LIMIT: positiveInt().default(10),
  // アクセストークンの期限（秒）。ふだんは15分。E2E でだけ短くする（4.2）
  ACCESS_TOKEN_TTL_SECONDS: positiveInt().default(900),

  // --- 段階6：通知（docs/機能定義書/06_通知.md） ---
  // メールの送り方。log なら送らずにサーバーのログに件名を出すだけ（手元と自動テスト）、resend なら Resend で送る（4.3）
  MAIL_DRIVER: z.enum(["log", "resend"], { error: "log か resend にしてください" }).default("log"),
  // メールの送り元。resend のときは要る
  MAIL_FROM: z.string().optional(),
  // Resend の API キー。resend のときは要る
  RESEND_API_KEY: z.string().optional(),
  // メールの本文に書く、イベントの詳細の URL の始まり（末尾の / は取る）
  APP_URL: z
    .url({ protocol: /^https?$/, error: "http:// か https:// で始まる URL にしてください" })
    .default("http://localhost:5173")
    .transform((value) => value.replace(/\/+$/, "")),
  // リマインダーの窓口の合言葉（4.5）。書かなければ、窓口はいつも断る
  REMINDER_SECRET: z.string().min(32, "32文字以上の推測されにくい値にしてください").optional(),
}).superRefine((env, context) => {
  if (env.MAIL_DRIVER !== "resend") return;
  if (!env.MAIL_FROM) context.addIssue({ code: "custom", path: ["MAIL_FROM"], message: "MAIL_DRIVER が resend のときは、送り元を設定してください" });
  if (!env.RESEND_API_KEY) context.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "MAIL_DRIVER が resend のときは、API キーを設定してください" });
});

/** 1以上の整数 */
function positiveInt() {
  return z.coerce
    .number({ error: "1以上の整数にしてください" })
    .int("1以上の整数にしてください")
    .min(1, "1以上の整数にしてください");
}

export type Env = z.infer<typeof envSchema>;

/**
 * 環境変数を確かめる（docs/非機能要件.md 4章）。足りない・形が違う項目を、まとめて1回で知らせる。
 * 値そのものは秘密のことがあるので、エラーの文言には項目の名前と直し方だけを書く。
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return parseWith(envSchema, source);
}

const databaseEnvSchema = z.object({
  DATABASE_URL: envSchema.shape.DATABASE_URL,
  DATABASE_CA_FILE: envSchema.shape.DATABASE_CA_FILE,
});

/** データベースの接続先だけを確かめる（database-connection.ts が使う。ほかの値がなくても、表を作る・テストで読み書きするのに使える） */
export function parseDatabaseEnv(source: Record<string, string | undefined>): z.infer<typeof databaseEnvSchema> {
  return parseWith(databaseEnvSchema, source);
}

function parseWith<T extends z.ZodType>(schema: T, source: Record<string, string | undefined>): z.infer<T> {
  // 空の値は、書かなかったのと同じに扱う（.env で「PORT=」とだけ書いたときなど）
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ""),
  );
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `環境変数の設定に問題があります。.env.example を見て、リポジトリの一番上の .env を直してください。\n${details}`,
    );
  }
  return result.data;
}
