import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useBlocker, useNavigate } from "react-router";
import { api } from "../api";
import { errorMessage } from "../api/types";
import { ME_KEY, useMe } from "../auth/use-me";
import { BackLink } from "../components/BackLink";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FormField } from "../components/FormField";
import { useToast } from "../components/toast-context";
import { profileSchema, type ProfileValues } from "../schemas/auth";
import { countChars } from "../schemas/text";

/** S-12 プロフィールの編集(F-05) */
export function ProfileEditPage() {
  const me = useMe().data!;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: me.displayName, bio: me.bio ?? "" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  // 保存したあとの移動は止めない。state は移動のときにまだ変わっていないので、ref で持つ
  const savedRef = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => isDirty && !savedRef.current && currentLocation.pathname !== nextLocation.pathname);
  const bio = useWatch({ control: form.control, name: "bio" });

  const save = async (v: ProfileValues) => {
    try {
      const updated = await api.users.updateProfile(v);
      queryClient.setQueryData(ME_KEY, updated);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      toast("保存しました");
      savedRef.current = true;
      navigate(`/users/${me.id}`, { replace: true });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <main>
      <title>プロフィールの編集 | イベント予約管理</title>
      <BackLink />
      <h1 className="mt-2 text-2xl font-bold">プロフィールの編集</h1>
      <form onSubmit={(e) => void form.handleSubmit(save)(e)} noValidate className="card mt-4 max-w-xl space-y-5 p-5">
        <FormField label="表示名" required hint="30文字まで" error={errors.displayName?.message}>
          {(p) => <input {...p} {...form.register("displayName")} className="input" />}
        </FormField>
        <FormField label="自己紹介" hint={`残り ${200 - countChars(bio)} 文字`} error={errors.bio?.message}>
          {(p) => <textarea {...p} {...form.register("bio")} rows={4} className="input" />}
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">
            キャンセル
          </button>
          <button type="submit" disabled={isSubmitting} className="btn-primary">
            {isSubmitting ? "送信中…" : "保存する"}
          </button>
        </div>
      </form>
      {blocker.state === "blocked" && (
        <ConfirmDialog title="書きかけの確認" confirmLabel="移る" onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()}>
          入力した内容は保存されません。移りますか？
        </ConfirmDialog>
      )}
    </main>
  );
}
