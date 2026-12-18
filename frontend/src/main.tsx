// 入力の検証を使う前に設定するため、最初に読み込む
import "./zod-config";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { setSessionExpiredHandler } from "./api/http";
import { ME_KEY } from "./auth/use-me";
import { ToastProvider } from "./components/Toast";
import "./index.css";
import { routes } from "./router";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

// ログインの出し直しに失敗したら(ログインが切れたら)、覚えていた中身を消す。ログインの画面に移る(機能定義書 01 4.2)
setSessionExpiredHandler(() => {
  queryClient.clear();
  queryClient.setQueryData(ME_KEY, null);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={createBrowserRouter(routes)} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
