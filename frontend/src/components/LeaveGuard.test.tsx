import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { createBrowserRouter, Link, RouterProvider, useNavigate } from "react-router";
import { describe, expect, it } from "vitest";
import { useLeaveGuard } from "./LeaveGuard";

// 書きかけのまま離れるときの確かめ(画面設計 4章。docs/テスト設計/05_画面の部品.md UI-46)
function Form() {
  const guard = useLeaveGuard(true);
  const navigate = useNavigate();
  return (
    <>
      <p>書く画面</p>
      <Link to="/next">一覧へ</Link>
      {/* 「← 戻る」(BackLink)やブラウザの戻ると同じ、ひとつ前へ戻る移動 */}
      <button type="button" onClick={() => void navigate(-1)}>
        戻る
      </button>
      {guard.dialog}
    </>
  );
}

/**
 * ひとつ前の画面(/before)から、書く画面(/form)へ来たところ。
 * 戻る移動はブラウザの履歴で非同期に進むので、メモリーの履歴でなく、ブラウザの履歴の道筋で確かめる
 */
async function setup() {
  window.history.replaceState({ usr: null, key: "before", idx: 0 }, "", "/before");
  const router = createBrowserRouter([
    { path: "/before", element: <p>前の画面</p> },
    { path: "/form", element: <Form /> },
    { path: "/next", element: <p>次の画面</p> },
  ]);
  // 本物の画面(main.tsx)と同じく StrictMode で包む
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await router.navigate("/form");
  await screen.findByText("書く画面");
  return router;
}

describe("useLeaveGuard", () => {
  it("書きかけで別の画面へ移ろうとすると確かめ、「移る」で移る", async () => {
    const user = userEvent.setup();
    const router = await setup();
    await user.click(screen.getByRole("link", { name: "一覧へ" }));
    expect(screen.getByRole("dialog", { name: "書きかけの確認" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移る" }));
    expect(await screen.findByText("次の画面")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/next");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ひとつ前へ戻るときも、「移る」で戻れる(「送信中…」のまま止まらない)", async () => {
    const user = userEvent.setup();
    const router = await setup();
    await user.click(screen.getByRole("button", { name: "戻る" }));
    expect(await screen.findByRole("dialog", { name: "書きかけの確認" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移る" }));
    expect(await screen.findByText("前の画面")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/before");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("「やめる」なら、その画面に残る", async () => {
    const user = userEvent.setup();
    const router = await setup();
    await user.click(screen.getByRole("button", { name: "戻る" }));
    await user.click(await screen.findByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("書く画面")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/form");
  });
});
