// 確認の枠(画面設計 4章「ダイアログ」「ボタンの二度押し」、13章。docs/テスト設計/05_画面の部品.md UI-48、UI-49)。
// Esc で閉じることは、本物の <dialog> が要るので E2E で確かめる(E2E-43)
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

function setup(onConfirm: () => Promise<unknown>) {
  const onClose = vi.fn();
  render(
    <ConfirmDialog title="削除の確認" confirmLabel="削除する" onConfirm={onConfirm} onClose={onClose}>
      削除しますか？
    </ConfirmDialog>,
  );
  return { onClose, user: userEvent.setup() };
}

describe("ConfirmDialog", () => {
  // UI-48
  it("開いたときは「やめる」が選ばれていて、Enter では実行しない", async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    const { onClose, user } = setup(onConfirm);
    expect(screen.getByRole("button", { name: "やめる" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // UI-49
  it("送っている間は押せず、1回だけ送る。終わったら閉じる", async () => {
    let finish = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { onClose, user } = setup(onConfirm);
    await user.dblClick(screen.getByRole("button", { name: "削除する" }));
    expect(screen.getByRole("button", { name: "送信中…" })).toBeDisabled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  // UI-49
  it("失敗したら開いたままにし、もう一度押せる", async () => {
    const onConfirm = vi.fn(() => Promise.reject(new Error("失敗")));
    const { onClose, user } = setup(onConfirm);
    await user.click(screen.getByRole("button", { name: "削除する" }));
    const button = await screen.findByRole("button", { name: "削除する" });
    expect(button).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
