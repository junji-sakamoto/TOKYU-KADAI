import { randomUUID, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { ApiError } from "../common/api-error.js";
import { APP_ENV } from "../common/env.module.js";
import type { Env } from "../common/env.js";
import { trimAll } from "../common/text.js";
import { parseBody } from "../common/validate.js";
import { DUPLICATE_EMAIL, type User, UsersRepository } from "../users/users.repository.js";
import { loginSchema, registerSchema } from "../users/users.schemas.js";
import { RefreshTokensRepository } from "./refresh-tokens.repository.js";
import { newRefreshToken, REFRESH_TOKEN_TTL_MS, sha256 } from "./tokens.js";

/** パスワードのハッシュの強さ（機能定義書 01 4.1） */
export const BCRYPT_COST = 10;

/**
 * いない人でログインしようとしたときにも、同じだけ時間をかけて比べるためのハッシュ。
 * かかった時間の違いから、メールアドレスが登録されているかを推測されないようにする
 */
const DUMMY_HASH = bcrypt.hashSync("dummy-password-0", BCRYPT_COST);

/** 画面に渡す2つのトークンと、ログインした人 */
export type Session = { user: User; accessToken: string; refreshToken: string };

/** アクセストークンの中身。ユーザーの ID（sub）と期限（exp）だけ */
type AccessPayload = { sub: string };

const LOGIN_FAILED = "メールアドレスまたはパスワードが違います";
const SESSION_ENDED = "ログインの期限が切れました。もう一度ログインしてください";

/**
 * 新規登録・ログイン・トークンの出し直し・ログアウト（docs/機能定義書/01_新規登録とログイン.md 4.1〜4.4。観点表 02 AS）
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly jwt: JwtService,
    @Inject(APP_ENV) private readonly env: Env,
  ) {}

  /** 今の日時。テストでは vi.setSystemTime で決める（JWT の部品も同じ時計を使う） */
  private now(): Date {
    return new Date();
  }

  /** F-01 新規登録。招待コード → 入力 → メールアドレスの重なり の順に確かめる */
  async register(body: unknown): Promise<Session> {
    // 招待コードを知らない人に、メールアドレスが使われているかを知られないよう、ほかの入力より先に確かめる（AS-03）
    const inviteCode = (body as { inviteCode?: unknown } | null)?.inviteCode;
    if (!this.isInviteCode(inviteCode)) {
      throw new ApiError(400, "INVITE_CODE_INVALID", "招待コードが違います", { inviteCode: ["招待コードが違います"] });
    }
    const input = parseBody(registerSchema, body);
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const user = await this.users.create({ email: input.email, passwordHash, displayName: input.displayName });
    if (user === DUPLICATE_EMAIL) {
      throw new ApiError(409, "DUPLICATE", "このメールアドレスはすでに登録されています", {
        email: ["このメールアドレスはすでに登録されています"],
      });
    }
    return this.startSession(user, randomUUID());
  }

  /** F-02 ログイン。どちらが違っても、同じ答えにする（AS-09） */
  async login(body: unknown): Promise<Session> {
    const input = parseBody(loginSchema, body);
    const user = await this.users.findByEmail(input.email);
    // いない人でも、同じだけ時間をかけて比べる
    const matched = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !matched) throw new ApiError(401, "LOGIN_FAILED", LOGIN_FAILED);
    return this.startSession(user, randomUUID());
  }

  /**
   * F-04 トークンの出し直し。使ったトークンは新しいものに取りかえる。
   * 使用済みのものがもう一度来たら、盗まれたとみなし、同じ family をすべて消す（AS-11）
   */
  async refresh(refreshToken: string | undefined): Promise<Session> {
    if (!refreshToken) throw new ApiError(401, "AUTH_REQUIRED", SESSION_ENDED);
    const result = await this.refreshTokens.use(sha256(refreshToken), this.now());
    if (result.status === "reused") await this.refreshTokens.deleteFamily(result.familyId);
    if (result.status !== "ok") throw new ApiError(401, "AUTH_REQUIRED", SESSION_ENDED);

    const user = await this.users.findById(result.userId);
    if (!user) throw new ApiError(401, "AUTH_REQUIRED", SESSION_ENDED);
    return this.startSession(user, result.familyId);
  }

  /** F-03 ログアウト。そのログイン（family）のトークンだけを消す。ほかの端末のログインは続く（AS-16） */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const familyId = await this.refreshTokens.familyOf(sha256(refreshToken));
    if (familyId) await this.refreshTokens.deleteFamily(familyId);
  }

  /**
   * アクセストークンを確かめ、ユーザーの ID を返す。
   * 期限切れ・署名違い・書き換えは、どれも TOKEN_EXPIRED（画面が出し直しを試す。AS-13、AS-14）
   */
  async verifyAccessToken(token: string): Promise<bigint> {
    try {
      const payload = await this.jwt.verifyAsync<AccessPayload>(token, { algorithms: ["HS256"] });
      if (!/^\d+$/.test(payload.sub)) throw new Error("sub の形が違う");
      return BigInt(payload.sub);
    } catch {
      throw new ApiError(401, "TOKEN_EXPIRED", SESSION_ENDED);
    }
  }

  /** 招待コードを比べる。長さが違っても例外にならないよう、ハッシュにしてから比べる（AS-04） */
  private isInviteCode(value: unknown): boolean {
    if (typeof value !== "string") return false;
    const given = Buffer.from(sha256(trimAll(value)), "hex");
    const expected = Buffer.from(sha256(this.env.INVITE_CODE), "hex");
    return timingSafeEqual(given, expected);
  }

  /** 2つのトークンを出す。そのときに、その人の期限の切れた行を消す（AS-15） */
  private async startSession(user: User, familyId: string): Promise<Session> {
    const now = this.now();
    await this.refreshTokens.deleteExpired(user.id, now);
    const refreshToken = newRefreshToken();
    await this.refreshTokens.save({
      userId: user.id,
      tokenHash: sha256(refreshToken),
      familyId,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
    });
    const accessToken = await this.jwt.signAsync({ sub: String(user.id) } satisfies AccessPayload, {
      algorithm: "HS256",
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
    });
    return { user, accessToken, refreshToken };
  }
}
