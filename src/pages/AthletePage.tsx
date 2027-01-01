import { useEffect, useState } from "react";
import { useAuthSession } from "../utils/useAuthSession";
import { useDashboardTheme } from "../utils/useDashboardTheme";
import { irelandTodayDateStr } from "../utils/irelandDate";
import SignInGate from "../components/shared/SignInGate";
import TabNav from "../components/shared/TabNav";
import ProfileMenu from "../components/shared/ProfileMenu";
import TodayTab from "../components/athlete/TodayTab";
import RaceTab from "../components/athlete/RaceTab";
import CalendarTab from "../components/athlete/CalendarTab";
import WorkoutsTab from "../components/athlete/WorkoutsTab";
import HealthTab from "../components/athlete/HealthTab";
import YearTab from "../components/athlete/YearTab";
import SourcesTab from "../components/athlete/SourcesTab";
import { longDate } from "../components/athlete/shared";
import styles from "./AthletePage.module.css";

/**
 * The athlete's own one-screen views, read live from the site's data, with a
 * menu along the bottom. The tab is kept in the address (#race, #health...)
 * so a view can be bookmarked or shared between devices.
 */

const TABS = [
  { id: "today", label: "Today", icon: "M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", Tab: TodayTab },
  { id: "race", label: "Race", icon: "M6 21V4M6 4h11l-2 4 2 4H6", Tab: RaceTab },
  { id: "calendar", label: "Calendar", icon: "M4 7h16v13H4zM4 11h16M9 4v4M15 4v4", Tab: CalendarTab },
  { id: "workouts", label: "Workouts", icon: "M3 12h4l2-6 4 12 2-6h6", Tab: WorkoutsTab },
  { id: "health", label: "Health", icon: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z", Tab: HealthTab },
  { id: "year", label: "Year", icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", Tab: YearTab },
  { id: "sources", label: "Sources", icon: "M9 7h6v10H9zM10 3h4v4h-4zM10 17h4v4h-4z", Tab: SourcesTab },
] as const;
type TabId = (typeof TABS)[number]["id"];

function tabFromHash(): TabId {
  const id = window.location.hash.replace("#", "");
  return (TABS.find((t) => t.id === id)?.id ?? "today") as TabId;
}

export default function AthletePage() {
  useDashboardTheme();
  const auth = useAuthSession();
  const [tab, setTab] = useState<TabId>(tabFromHash);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (auth.status === "loading") return <div className={styles.page}><p className={styles.message}>Loading…</p></div>;
  if (auth.status === "signed-out") return <SignInGate title="Athlete" />;

  const current = TABS.find((t) => t.id === tab)!;
  const choose = (id: TabId) => {
    history.replaceState(null, "", id === "today" ? window.location.pathname : `#${id}`);
    setTab(id);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <TabNav
          items={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Trends", href: "/dashboard/trends" },
            { label: "Coaching", href: "/dashboard/coaching" },
            { label: "Meals", href: "/dashboard/meals" },
            { label: "Athlete", href: "/dashboard/athlete", active: true },
            { label: "Race", href: "/dashboard/race" },
          ]}
          trailing={<ProfileMenu />}
        />
      </div>

      <main className={styles.hero}>
        <p className={styles.date}>
          {longDate(irelandTodayDateStr())}
          {tab !== "today" && <> · {current.label}</>}
        </p>
        {tab !== "today" && <h1 className={styles.headline}>{current.label}</h1>}
        <current.Tab />
      </main>

      <nav className={styles.dock} aria-label="Athlete views">
        <span className={styles.dockBadge}>MB</span>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`${styles.dockItem} ${t.id === tab ? styles.dockOn : ""}`}
            onClick={() => choose(t.id)}
            aria-label={t.label}
            aria-current={t.id === tab ? "page" : undefined}
            title={t.label}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className={styles.dockLabel}>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
