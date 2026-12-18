import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ComposeToggle } from "./ComposeToggle";

// 書く欄を開く形(画面設計 4章「書く欄」、CR-003)
function Sample({ onSent }: { onSent?: () => void }) {
  const [text, setText] = useState("");
  return (
    <ComposeToggle openLabel="＋ 新しく問い合わせる" dirty={text !== ""} onDiscard={() => setText("")}>
      {({ cancelButton, close }) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close();
            onSent?.();
          }}
        >
          <label>
            本文
            <textarea value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {cancelButton}
          <button type="submit">送る</button>
        </form>
      )}
    </ComposeToggle>
  );
}

describe("ComposeToggle", () => {
  it("最初は閉じていて、押すと欄が開き、最初の欄が選ばれる", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    expect(screen.queryByLabelText("本文")).toBeNull();

    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    expect(screen.getByLabelText("本文")).toHaveFocus();
    expect(screen.getByRole("button", { name: "キャンセル" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "＋ 新しく問い合わせる" })).toBeNull();
  });

  it("書きかけがなければ、キャンセルですぐ閉じ、開くボタンにフォーカスが戻る", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("本文")).toBeNull();
    expect(screen.getByRole("button", { name: "＋ 新しく問い合わせる" })).toHaveFocus();
  });

  it("書きかけがあると確かめる。「やめる」なら欄は開いたまま、書いた内容も残る", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.type(screen.getByLabelText("本文"), "書きかけ");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(screen.getByRole("dialog", { name: "書きかけの確認" })).toHaveTextContent("入力した内容は消えます。閉じますか？");
    await user.click(screen.getByRole("button", { name: "やめる" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("本文")).toHaveValue("書きかけ");
  });

  it("書きかけがあるとき「閉じる」を選ぶと、欄が閉じて入力が消え、開くボタンにフォーカスが戻る", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.type(screen.getByLabelText("本文"), "書きかけ");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    await user.click(screen.getByRole("button", { name: "閉じる" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "＋ 新しく問い合わせる" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    expect(screen.getByLabelText("本文")).toHaveValue("");
  });

  it("送れたら欄を閉じる", async () => {
    const user = userEvent.setup();
    let sent = 0;
    render(<Sample onSent={() => sent++} />);
    await user.click(screen.getByRole("button", { name: "＋ 新しく問い合わせる" }));
    await user.type(screen.getByLabelText("本文"), "質問です");
    await user.click(screen.getByRole("button", { name: "送る" }));

    expect(sent).toBe(1);
    expect(screen.queryByLabelText("本文")).toBeNull();
  });
});
