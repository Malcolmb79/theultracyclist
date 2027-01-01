import { useState } from "react";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { PLAN_KEY_DATES } from "../../data/planKeyDates";
import { addDays, isRide, mondayOf, useJson, type Activity } from "./shared";
import styles from "../../pages/AthletePage.module.css";

type TpEvent = { date: string; title: string; durationMinutes?: number | null; tss?: number | null; description?: string };

/** A month: what was ridden, what TrainingPeaks has planned, and the plan's key dates. */
export default function CalendarTab() {
  const today = irelandTodayDateStr();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  // The grid starts on the Monday on or before the 1st.
  const start = mondayOf(first);
  const { data: acts } = useJson<{ activities: Activity[] }>(`/api/activities?since=${start}`);
  const { data: tp } = useJson<{ events: TpEvent[] }>("/api/trainingpeaks-calendar");
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDay = new Map<string, Activity[]>();
  for (const a of acts?.activities ?? []) byDay.set(a.date, [...(byDay.get(a.date) ?? []), a]);
  // Planned sessions not yet done; a finished one carries "Actual Time".
  const planned = new Map<string, TpEvent[]>();
  for (const e of tp?.events ?? []) if (!/Actual Time/.test(e.description ?? "")) planned.set(e.date, [...(planned.get(e.date) ?? []), e]);
  const keys = new Map(PLAN_KEY_DATES.map((k) => [k.date, k]));

  const shift = (n: number) => {
    const d = new Date(`${month}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 7));
  };
  const monthKm = [...byDay.entries()].filter(([d]) => d.startsWith(month)).flatMap(([, a]) => a).filter(isRide).reduce((t, a) => t + (a.distanceKm ?? 0), 0);

  return (
    <section className={styles.card}>
      <header className={styles.cardHead}>
        <button type="button" className={styles.navButton} onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <h2>
          {new Date(`${first}T00:00:00Z`).toLocaleDateString("en-IE", { month: "long", year: "numeric", timeZone: "UTC" })} · {Math.round(monthKm)} km
        </h2>
        <button type="button" className={styles.navButton} onClick={() => shift(1)} aria-label="Next month">›</button>
      </header>
      <div className={styles.calendar}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d} className={styles.calHead}>{d}</span>
        ))}
        {days.map((d) => {
          const done = byDay.get(d) ?? [];
          const plan = d >= today ? planned.get(d) ?? [] : [];
          const key = keys.get(d);
          return (
            <div key={d} className={`${styles.calDay} ${d.startsWith(month) ? "" : styles.dim} ${d === today ? styles.calToday : ""}`}>
              <span className={styles.calNum}>{Number(d.slice(8))}</span>
              {key && <span className={`${styles.calItem} ${styles.calKey}`} title={key.detail}>{key.title}</span>}
              {done.map((a) => (
                <span key={a.id} className={`${styles.calItem} ${styles.calDone}`} title={a.name}>
                  {a.distanceKm ? `${Math.round(a.distanceKm)} km` : `${a.durationMinutes ?? ""} min`} {isRide(a) ? "" : a.sport}
                </span>
              ))}
              {plan.map((e, i) => (
                <span key={i} className={`${styles.calItem} ${styles.calPlan}`} title={e.title}>
                  {e.title.replace(/^[A-Za-z]+: /, "")}
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <p className={styles.source}>
        <span className={styles.calDone}>Done</span> · <span className={styles.calPlan}>Planned (TrainingPeaks, next two weeks)</span> · <span className={styles.calKey}>Key date</span>
      </p>
    </section>
  );
}
