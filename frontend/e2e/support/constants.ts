// E2E で使う番地。手元で動かすサーバー(3000番)とぶつからないように、別の番地にする(docs/技術スタック.md 5章)
export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

/** E2E の見本の招待コード(本物ではない。E2E の使い捨てのサーバーだけで使う) */
export const E2E_INVITE_CODE = "e2e-invite-code";

/**
 * E2E のアクセストークンの期限(秒)。ふだんは15分だが、期限が切れても操作を続けられること(AC-1-6。E2E-10)を
 * 待てる長さで確かめるため、短くする
 * 3秒にしていたが、ほかのテストの途中でも切れ、期限を延ばす頼みの途中で画面を移すとログインが切れて、ときどき落ちた(E2E-13、E2E-28)。
 * 期限切れを確かめないテストではなるべく切れないよう、15秒にする
 */
export const E2E_ACCESS_TOKEN_TTL_SECONDS = 15;

/** E2E の運営者のメールアドレス(見本。サーバーの OPERATOR_EMAILS に入れる) */
export const E2E_OPERATOR_EMAIL = "operator@example.com";
