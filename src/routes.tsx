import { createBrowserRouter } from "react-router-dom";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import RecordPage from "./pages/RecordPage";
import PreviousRecordPage from "./pages/PreviousRecordPage";
import CausePage from "./pages/CausePage";
import JourneyPage from "./pages/JourneyPage";
import JourneyEntryPage from "./pages/JourneyEntryPage";
import FollowPage from "./pages/FollowPage";
import AboutPage from "./pages/AboutPage";
import DashboardPage from "./pages/DashboardPage";
import TrendsPage from "./pages/TrendsPage";
import CoachingPage from "./pages/CoachingPage";
import SettingsPage from "./pages/SettingsPage";
import RacePage from "./pages/RacePage";
import MealsPage from "./pages/MealsPage";
import AthletePage from "./pages/AthletePage";
import LiveTrackerPage from "./pages/LiveTrackerPage";
import NotFoundPage from "./pages/NotFoundPage";

export const router = createBrowserRouter([
  // Not part of the public Layout (no nav/footer) — private tool, not linked from the site.
  { path: "/dashboard", element: <DashboardPage /> },
  { path: "/dashboard/trends", element: <TrendsPage /> },
  { path: "/dashboard/coaching", element: <CoachingPage /> },
  { path: "/dashboard/settings", element: <SettingsPage /> },
  { path: "/dashboard/race", element: <RacePage /> },
  { path: "/dashboard/meals", element: <MealsPage /> },
  { path: "/dashboard/athlete", element: <AthletePage /> },
  // Also standalone (own dark "mission control" look, no site nav/footer) -
  // public and unauthenticated, unlike the /dashboard routes above, since
  // it's meant to be shared with followers during the attempt itself.
  { path: "/live", element: <LiveTrackerPage /> },
  {
    element: <Layout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/the-record", element: <RecordPage /> },
      { path: "/previous-record", element: <PreviousRecordPage /> },
      { path: "/the-cause", element: <CausePage /> },
      { path: "/journey", element: <JourneyPage /> },
      { path: "/journey/:slug", element: <JourneyEntryPage /> },
      { path: "/follow", element: <FollowPage /> },
      { path: "/about", element: <AboutPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
