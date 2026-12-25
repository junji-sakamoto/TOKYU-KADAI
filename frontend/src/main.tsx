// 入力の検証を使う前に設定するため、最初に読み込む
import "./zod-config";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { setSessionExpiredHandler } from "./api/http";
import { expireSession } from "./auth/expire-session";
import { ToastProvider } from "./components/Toast";
import "./index.css";
import { routes } from "./router";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

setSessionExpiredHandler(() => expireSession(queryClient));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={createBrowserRouter(routes)} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
