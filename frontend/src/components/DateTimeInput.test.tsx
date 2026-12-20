import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DateTimeInput } from "./DateTimeInput";

// 日時の欄を日付と時刻に分ける(CR-006、docs/テスト設計/05_画面の部品.md UI-20〜22)
function Sample({ initial = "", onChange }: { initial?: string; onChange: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="start">開始の日時</label>
      <DateTimeInput
        label="開始の日時"
        fieldProps={{ id: "start", "aria-invalid": false }}
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
      />
      <button type="button" onClick={() => setValue("2027-02-01T09:00")}>
        外から入れる
      </button>
    </>
  );
}

const dateField = () => screen.getByRole("textbox", { name: "開始の日時" });
const timeField = () => screen.getByRole("combobox", { name: "開始の日時の時刻" });

describe("DateTimeInput", () => {
  // UI-20
  it("日付と時刻の両方を選ぶと、日本時間の日時を渡す。時刻は15分ごと", async () => {
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    // 時刻の一覧は「時刻」+ 96個(00:00〜23:45)
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(97);
    expect(options[1]).toHaveTextContent("00:00");
    expect(options.at(-1)).toHaveTextContent("23:45");

    fireEvent.change(dateField(), { target: { value: "2027-01-10" } });
    await userEvent.selectOptions(timeField(), "10:15");
    expect(onChange).toHaveBeenLastCalledWith("2027-01-10T10:15");
  });

  // UI-21
  it("片方だけなら空を渡し、選んだ方は欄に残る", async () => {
    const onChange = vi.fn<(v: string) => void>();
    render(<Sample onChange={onChange} />);
    await userEvent.selectOptions(timeField(), "10:00");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(timeField()).toHaveValue("10:00");

    fireEvent.change(dateField(), { target: { value: "2027-01-10" } });
    expect(onChange).toHaveBeenLastCalledWith("2027-01-10T10:00");
    // 日付を消すと、また空
    fireEvent.change(dateField(), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(timeField()).toHaveValue("10:00");
  });

  // UI-22
  it("15分の刻みにない時刻も選ばれたまま見せる。外から入れた値に合わせる", async () => {
    render(<Sample initial="2027-01-10T10:07" onChange={vi.fn<(v: string) => void>()} />);
    expect(dateField()).toHaveValue("2027/01/10");
    expect(timeField()).toHaveValue("10:07");
    expect(screen.getAllByRole("option")).toHaveLength(98);

    await userEvent.click(screen.getByRole("button", { name: "外から入れる" }));
    expect(dateField()).toHaveValue("2027/02/01");
    expect(timeField()).toHaveValue("09:00");
  });
});
