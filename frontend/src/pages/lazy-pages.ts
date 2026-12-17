import { lazy } from "react";

// カレンダーとグラフは大きいので、その画面を開いたときに読む(非機能要件 2章)
export const CalendarPage = lazy(() => import("./CalendarPage"));
export const EventStatsPage = lazy(() => import("./EventStatsPage"));
