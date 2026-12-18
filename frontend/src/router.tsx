import { Suspense } from "react";
import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "./auth/guards";
import { Layout } from "./components/Layout";
import { RouteError } from "./components/RouteError";
import { EventDetailPage } from "./pages/EventDetailPage";
import { EventFormPage } from "./pages/EventFormPage";
import { EventsPage } from "./pages/EventsPage";
import { LoginPage } from "./pages/LoginPage";
import { MyEventsPage } from "./pages/MyEventsPage";
import { MyRegistrationsPage } from "./pages/MyRegistrationsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { ProfileEditPage } from "./pages/ProfileEditPage";
import { CalendarPage, EventStatsPage } from "./pages/lazy-pages";
import { AnnouncementFormPage } from "./pages/AnnouncementFormPage";
import { FeedbackPage } from "./pages/FeedbackPage";
import { InquiriesPage } from "./pages/InquiriesPage";
import { InquiryDetailPage } from "./pages/InquiryDetailPage";
import { OperatorInquiriesPage } from "./pages/OperatorInquiriesPage";
import { SignupPage } from "./pages/SignupPage";
import { UserPage } from "./pages/UserPage";

const loading = <p className="p-4 text-sm text-slate-500">読み込み中…</p>;

/** URL と画面の対応(画面設計 1章) */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/signup", element: <SignupPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <Layout />,
            children: [
              { path: "/", element: <EventsPage /> },
              { path: "/events/new", element: <EventFormPage /> },
              { path: "/events/:id", element: <EventDetailPage /> },
              { path: "/events/:id/edit", element: <EventFormPage /> },
              { path: "/events/:id/announcements/new", element: <AnnouncementFormPage /> },
              { path: "/events/:id/feedback", element: <FeedbackPage /> },
              { path: "/inquiries", element: <InquiriesPage /> },
              { path: "/inquiries/:id", element: <InquiryDetailPage /> },
              { path: "/operator/inquiries", element: <OperatorInquiriesPage /> },
              { path: "/me/registrations", element: <MyRegistrationsPage /> },
              { path: "/me/events", element: <MyEventsPage /> },
              { path: "/me/events/:id", element: <Suspense fallback={loading}><EventStatsPage /></Suspense> },
              { path: "/notifications", element: <NotificationsPage /> },
              { path: "/calendar", element: <Suspense fallback={loading}><CalendarPage /></Suspense> },
              { path: "/users/:id", element: <UserPage /> },
              { path: "/settings/profile", element: <ProfileEditPage /> },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];
