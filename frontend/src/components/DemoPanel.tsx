import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import type { Api } from "../api/mock-api";
import { useMe } from "../auth/use-me";
import { HINT } from "../lib/button-hints";
import { useToast } from "./toast-context";
import { Tooltip } from "./Tooltip";

/**
 * 試作のためだけの操作盤。本物の形(VITE_API_MODE=real)には出さない(段階8の終わりに、ダミーと一緒に消す。CR-004)。
 * ログインする人を変える、ほかの人の申し込み(リアルタイムの通知)を起こす、データを最初に戻す
 */
export function DemoPanel({ demo }: { demo: NonNullable<Api["demo"]> }) {
  const [open, setOpen] = useState(false);
  const me = useMe().data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const refresh = async () => {
    queryClient.clear();
    await queryClient.invalidateQueries();
  };

  return (
    <div className="fixed bottom-36 left-2 z-40 md:bottom-4 md:left-4">
      {open ? (
        <section aria-label="デモの操作盤" className="w-64 rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-3 text-sm shadow-lg">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-amber-900">デモの操作盤</h2>
            <button type="button" onClick={() => setOpen(false)} className="rounded px-2 text-amber-900 hover:bg-amber-100">
              閉じる
            </button>
          </div>
          <p className="mt-1 text-xs text-amber-900">試作だけの機能です。データはブラウザの中だけにあり、再読み込みで最初に戻ります。</p>
          <label className="mt-3 block text-xs font-medium text-amber-900">
            ログインする人
            <select
              value={me?.id ?? ""}
              onChange={async (e) => {
                demo.switchUser(e.target.value || null);
                await refresh();
                navigate("/");
              }}
              className="input mt-1 py-1 text-sm"
            >
              {demo.users().map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-secondary mt-2 w-full"
            onClick={() => {
              const text = demo.someoneRegisters();
              if (!text) toast("申し込みを受け付けている、自分のイベントがありません", "error");
            }}
          >
            ほかの人が申し込む（通知）
          </button>
          <button
            type="button"
            className="btn-secondary mt-2 w-full"
            onClick={async () => {
              demo.reset();
              await refresh();
              toast("データを最初に戻しました");
            }}
          >
            データを最初に戻す
          </button>
        </section>
      ) : (
        <Tooltip text={HINT.demo} align="start">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-full border-2 border-dashed border-amber-500 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 shadow"
          >
            デモ
          </button>
        </Tooltip>
      )}
    </div>
  );
}
