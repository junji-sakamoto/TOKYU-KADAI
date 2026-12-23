import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseDateText } from "../lib/date-text";
import { DatePicker } from "./DatePicker";

// 自前のカレンダー(CR-007、docs/テスト設計/05_画面の部品.md UI-23〜26)
function Sample({ initial = "", onChange = () => {} }: { initial?: string; onChange?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="start">開始の日時</label>
      <DatePicker
        label="開始の日時"
        fieldProps={{ id: "start", "aria-invalid": false }}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
      />
      <p>外</p>
    </>
  );
}

const field = () => screen.getByRole("textbox", { name: "開始の日時" });
const dialog = () => screen.queryByRole("dialog", { name: "開始の日時のカレンダー" });

describe("DatePicker", () => {
  beforeEach(() => {
    // 今日を日本時間の 2027年1月10日 にする(日付だけ動かし、タイマーは本物のまま)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-10T03:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  // UI-23
  it("欄を押すと開き、＋で翌月、－で前の月。マウスを当てると「翌月」「前の月」と出る", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.click(field());
    expect(dialog()).toBeInTheDocument();
    expect(screen.getByText("2027年1月")).toBeInTheDocument();
    // 今日に印
    expect(screen.getByRole("button", { name: "2027年1月10日" })).toHaveAttribute("aria-current", "date");

    const next = screen.getByRole("button", { name: "翌月" });
    expect(next).toHaveTextContent("＋");
    await user.hover(next);
    expect(screen.getByRole("tooltip")).toHaveTextContent("翌月");
    await user.click(next);
    expect(screen.getByText("2027年2月")).toBeInTheDocument();

    const prev = screen.getByRole("button", { name: "前の月" });
    expect(prev).toHaveTextContent("－");
    await user.hover(prev);
    expect(screen.getByRole("tooltip")).toHaveTextContent("前の月");
    await user.click(prev);
    await user.click(prev);
    expect(screen.getByText("2026年12月")).toBeInTheDocument();
  });

  // UI-24
  it("日を押すと選んで閉じる。×、Esc、外を押しても閉じる", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    await user.click(field());
    await user.click(screen.getByRole("button", { name: "2027年1月15日" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01-15");
    expect(field()).toHaveValue("2027/01/15");
    expect(dialog()).not.toBeInTheDocument();

    // 開き直すと、選んだ日に色(押された状態)
    await user.click(field());
    expect(screen.getByRole("button", { name: "2027年1月15日" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "閉じる" }));
    expect(dialog()).not.toBeInTheDocument();

    await user.click(field());
    await user.keyboard("{Escape}");
    expect(dialog()).not.toBeInTheDocument();
    expect(field()).toHaveFocus();

    await user.click(field());
    await user.click(screen.getByText("外"));
    expect(dialog()).not.toBeInTheDocument();
  });

  // UI-25
  it("手で入れた日付も受け付け、形が違う・ない日は空にする", () => {
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    fireEvent.change(field(), { target: { value: "2027/1/15" } });
    expect(onChange).toHaveBeenLastCalledWith("2027-01-15");
    fireEvent.change(field(), { target: { value: "2027/02/30" } });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(field()).toHaveValue("2027/02/30"); // 入れた文字は消さない

    expect(parseDateText("2027-01-15")).toBe("2027-01-15");
    expect(parseDateText("2028/2/29")).toBe("2028-02-29"); // うるう年
    expect(parseDateText("2027/2/29")).toBeNull();
    expect(parseDateText("2027/13/01")).toBeNull();
    expect(parseDateText("1月15日")).toBeNull();
  });

  // UI-26
  it("キーボードで開き、矢印で日を動かし(月の終わりから翌月へ)、Enter で選ぶ", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample initial="2027-01-30" onChange={onChange} />);
    act(() => field().focus());
    await user.keyboard("{ArrowDown}");
    expect(dialog()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2027年1月30日" })).toHaveFocus();

    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByText("2027年2月")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2027年2月1日" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "2027年2月8日" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("2027-02-08");
    expect(dialog()).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  // UI-27(CR-008)
  it("外から値が空になったら欄も空。手で打っている途中の文字は消さない", () => {
    function Outer() {
      const [value, setValue] = useState("2027-01-15");
      return (
        <>
          <label htmlFor="from">この日から</label>
          <DatePicker label="この日から" fieldProps={{ id: "from", "aria-invalid": false }} value={value} onChange={setValue} />
          <button type="button" onClick={() => setValue("")}>
            札を消す
          </button>
        </>
      );
    }
    render(<Outer />);
    const from = () => screen.getByRole("textbox", { name: "この日から" });
    expect(from()).toHaveValue("2027/01/15");
    fireEvent.click(screen.getByRole("button", { name: "札を消す" }));
    expect(from()).toHaveValue("");

    fireEvent.change(from(), { target: { value: "2027/01" } });
    expect(from()).toHaveValue("2027/01");
  });

  // UI-31(CR-008 の確認中の要望)
  it("欄を押して開いたあと、手で打ち始めると閉じ、打ち終わった日付が値になる", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    await user.click(field());
    expect(dialog()).toBeInTheDocument();
    await user.keyboard("2");
    expect(dialog()).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
    await user.keyboard("027/01/15");
    expect(dialog()).not.toBeInTheDocument();
    expect(field()).toHaveValue("2027/01/15");
    expect(onChange).toHaveBeenLastCalledWith("2027-01-15");
  });

  // UI-45(CR-009)
  it("数字だけで打った日付は、打っている間はそのまま、欄を離れると 2027/03/01 の形に書き直す", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    await user.click(field());
    await user.keyboard("202731");
    expect(field()).toHaveValue("202731"); // 打っている途中は書き換えない
    expect(onChange).toHaveBeenLastCalledWith("2027-03-01");
    await user.click(screen.getByText("外"));
    expect(field()).toHaveValue("2027/03/01");

    // 8けたも同じ。7けたは読まず、文字もそのまま残す
    await user.clear(field());
    await user.keyboard("20271231");
    await user.click(screen.getByText("外"));
    expect(field()).toHaveValue("2027/12/31");
    expect(onChange).toHaveBeenLastCalledWith("2027-12-31");

    await user.clear(field());
    await user.keyboard("2027111");
    await user.click(screen.getByText("外"));
    expect(field()).toHaveValue("2027111");
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("Tab でカレンダーの外へ移ると閉じる。カレンダーの中の何もないところを押しても閉じない", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Sample />
        <button type="button">次の欄</button>
      </>,
    );
    await user.click(field());
    await user.click(screen.getByText("2027年1月"));
    expect(dialog()).toBeInTheDocument();

    // Tab は、まずカレンダーの中のボタン(－、＋、×、日、今日)を順にたどる。その間は開いたまま
    await user.click(field());
    const next = screen.getByRole("button", { name: "次の欄" });
    for (let i = 0; i < 10 && document.activeElement !== next; i++) {
      expect(dialog()).toBeInTheDocument();
      await user.tab();
    }
    expect(next).toHaveFocus();
    expect(dialog()).not.toBeInTheDocument();
  });

  it("align=end のときは、カレンダーを欄の右端にそろえて開く", async () => {
    const user = userEvent.setup();
    render(<DatePicker label="この日まで" fieldProps={{ id: "to", "aria-invalid": false }} value="" onChange={() => {}} align="end" />);
    await user.click(screen.getByRole("textbox"));
    expect(screen.getByRole("dialog", { name: "この日までのカレンダー" })).toHaveClass("right-0");
  });
});
