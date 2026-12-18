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
});

export type Env = z.infer<typeof envSchema>;

/**
 * 環境変数を確かめる（docs/非機能要件.md 4章）。足りない・形が違う項目を、まとめて1回で知らせる。
 * 値そのものは秘密のことがあるので、エラーの文言には項目の名前と直し方だけを書く。
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // 空の値は、書かなかったのと同じに扱う（.env で「PORT=」とだけ書いたときなど）
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ""),
  );
  const result = envSchema.safeParse(cleaned);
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
