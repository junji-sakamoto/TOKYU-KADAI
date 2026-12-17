import { type ReactNode, useId } from "react";

/**
 * 見出し、入力欄、説明またはエラーの組み合わせ(RaiseChat の Field を、react-hook-form 用に直した)。
 * エラーは入力欄のすぐ下に出し、読み上げにも伝える(画面設計 14章)
 */
export function FormField({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && <span className="ml-1 text-xs text-red-700">必須</span>}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? noteId : undefined })}
      {(error || hint) && (
        <p id={noteId} role={error ? "alert" : undefined} className={`mt-1 text-sm ${error ? "text-red-700" : "text-slate-500"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
