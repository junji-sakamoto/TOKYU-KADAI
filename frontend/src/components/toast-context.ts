import { createContext, useContext } from "react";

export type ToastKind = "info" | "error";
export type ShowToast = (text: string, kind?: ToastKind) => void;

export const ToastContext = createContext<ShowToast>(() => {});

/** 画面の下に、短いお知らせを出す */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}
