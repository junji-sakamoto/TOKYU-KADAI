// E2E で使う番地。手元で動かすサーバー(3000番)とぶつからないように、別の番地にする(docs/技術スタック.md 5章)
export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`;
