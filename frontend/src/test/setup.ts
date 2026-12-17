import "@testing-library/jest-dom/vitest";
import "../zod-config";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// 前のテストの画面を残さない
afterEach(() => {
  cleanup();
});

// jsdomには、モーダルを開く機能がない
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};

// jsdomには、画面を動かす機能がない
Element.prototype.scrollIntoView = vi.fn();
