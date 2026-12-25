/**
 * ボタンの説明(ツールチップ)の文(画面設計 4.1「ボタンの説明の一覧」と同じ)。
 * 付けるのは、大事な操作と、絵だけのボタンだけ。名前でわかるボタン(「保存する」など)には付けない
 */
export const HINT = {
  bell: "自分あての通知の一覧を開きます",
  menu: "プロフィール、問い合わせ、ログアウトのメニューを開きます",
  createEvent: "新しいイベントを作ります",
  prevMonth: "前の月",
  nextMonth: "翌月",
  closeCalendar: "閉じる",
  register: "申し込むと参加が確定し、参加用の URL が見えるようになります",
  cancelRegistration: "申し込みを取り消します。満席になると、もう一度申し込めないことがあります",
  publish: "ほかの人が見て申し込めるようになります。下書きには戻せません",
  cancelEvent: "元に戻せません。申し込んだ人に知らせます",
  deleteEvent: "元に戻せません。申し込みがあるときは削除できません",
  editEvent: "イベントの内容を直します",
  stats: "参加者の一覧と、申込数のグラフを見ます",
  announce: "申し込み中の人全員に、アプリの通知とメールで連絡します",
  answer: "この質問に答えます。答えはイベントを見られる人全員に見えます",
  deleteQuestion: "この質問を消します",
  feedback: "星と感想を主催者に送ります。名前は伝わりません",
  csv: "参加者の一覧を、Excel で開ける形で保存します",
  navSearch: "イベントを探します",
  navCalendar: "イベントを月の表で見ます",
  navRegistrations: "自分が申し込んだイベントを見ます",
  navOrganizing: "自分が主催するイベントを見ます",
  tag: "このタグのイベントだけを表示します",
  removeFilter: "この条件を外します",
  filters: "カテゴリ、開催形式、日付、空きありで絞り込む欄を開きます",
  sort: "一覧の並び順を変えます",
  inquiryStatus: "対応の状態を変えます。完了にすると、どちらも返信できなくなります",
  calendarAll: "公開中のイベントを、すべて出します",
  calendarMine: "自分が申し込んだものと、主催するものだけを出します",
  calendarMonth: "1か月分を表で見ます",
  calendarWeek: "1週間分を時間ごとに見ます。今月からは、今日の週が出ます",
} as const;

/** カレンダーの「前」「次」「今日」。月の表示か週の表示かで文が変わる(CR-012) */
export const calendarMoveHint = (view: "month" | "week") => {
  const unit = view === "week" ? "週" : "月";
  return { prev: `前の${unit}へ移ります`, next: `次の${unit}へ移ります`, today: `今日を含む${unit}に戻ります` };
};

/** 押せないボタンは、説明のあとに押せない理由も出す */
export function withReason(hint: string, reason: string | null | undefined): string {
  return reason ? `${hint}（${reason}）` : hint;
}
