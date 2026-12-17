import { z } from "zod";

// サーバーの CSP は eval を許さない(段階0から helmet で付ける)。Zod が eval を使えるか試すと、
// CSP の違反として記録されるため、初めから使わない設定にする(RaiseChat と同じ)。入力の検証の結果は変わらない
z.config({ jitless: true });
