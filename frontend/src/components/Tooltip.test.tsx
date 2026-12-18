import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tooltip } from "./Tooltip";

// ボタンの説明(画面設計 4章「ボタンの説明」、CR-003)
describe("Tooltip", () => {
  it("マウスを当てると説明が出て、離れると消える", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip text="元に戻せません">
        <button type="button">中止する</button>
      </Tooltip>,
    );
    expect(screen.queryByRole("tooltip")).toBeNull();

    await user.hover(screen.getByRole("button", { name: "中止する" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("元に戻せません");

    await user.unhover(screen.getByRole("button", { name: "中止する" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("キーボード(Tab)で選んでも出て、Esc で消える", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip text="通知の一覧を開きます">
        <button type="button">通知</button>
      </Tooltip>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "通知" })).toHaveFocus();
    expect(screen.getByRole("tooltip")).toHaveTextContent("通知の一覧を開きます");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("Esc で消したあとは、マウスを動かしても出し直さない。離れてから当て直すと出る", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Tooltip text="元に戻せません">
          <button type="button">中止する</button>
        </Tooltip>
        <p>ほかの所</p>
      </>,
    );
    const button = screen.getByRole("button", { name: "中止する" });
    await user.hover(button);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();

    await user.pointer({ target: button, coords: { x: 3, y: 3 } });
    expect(screen.queryByRole("tooltip")).toBeNull();

    await user.unhover(button);
    await user.hover(button);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("選ぶのをやめると消える", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Tooltip text="説明">
          <button type="button">一つめ</button>
        </Tooltip>
        <button type="button">二つめ</button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    await user.tab();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("説明が出ていないときも、ボタンの説明として読み上げソフトに伝わる", () => {
    render(
      <Tooltip text="申し込みを取り消します">
        <button type="button">キャンセルする</button>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "キャンセルする" })).toHaveAccessibleDescription("申し込みを取り消します");
  });

  it("もとからある説明(押せない理由)は残したまま、説明を足す", () => {
    render(
      <>
        <Tooltip text="元に戻せません">
          <button type="button" disabled aria-describedby="reason">
            削除
          </button>
        </Tooltip>
        <p id="reason">申し込みがあるので削除できません</p>
      </>,
    );
    expect(screen.getByRole("button", { name: "削除" })).toHaveAccessibleDescription("申し込みがあるので削除できません 元に戻せません");
  });

  it("指で触れたとき(スマートフォン)は出さない", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip text="元に戻せません">
        <button type="button">中止する</button>
      </Tooltip>,
    );
    await user.pointer({ keys: "[TouchA]", target: screen.getByRole("button", { name: "中止する" }) });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("押せないボタンでも、マウスを当てると出る", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip text="元に戻せません（申し込みがあるので削除できません）">
        <button type="button" disabled>
          削除
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "削除" });
    // 押せないボタンはマウスの動きを受け取らないので、外側の span が受け取る
    expect(button).toHaveClass("pointer-events-none");
    await user.hover(button.parentElement!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("申し込みがあるので削除できません");
  });
});
