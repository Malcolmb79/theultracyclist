import { useState } from "react";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { isRide, longDate, useJson, type Activity } from "./shared";
import styles from "../../pages/AthletePage.module.css";

/** Every activity since the start of last year, newest first. */
export default function WorkoutsTab() {
  const year = Number(irelandTodayDateStr().slice(0, 4));
  const { data, loading } = useJson<{ activities: Activity[] }>(`/api/activities?since=${year - 1}-01-01`);
  const [filter, setFilter] = useState<"all" | "rides" | "other">("all");
  const [open, setOpen] = useState<string | null>(null);
  const list = [...(data?.activities ?? [])]
    .sort((a, b) => (b.startDate ?? b.date).localeCompare(a.startDate ?? a.date))
    .filter((a) => filter === "all" || (filter === "rides" ? isRide(a) : !isRide(a)));

  return (
    <section className={styles.card}>
      <header className={styles.cardHead}>
        <h2>Workouts · {list.length}</h2>
        <div className={styles.segmented}>
          {(["all", "rides", "other"] as const).map((f) => (
            <button key={f} type="button" className={filter === f ? styles.segOn : undefined} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "rides" ? "Rides" : "Other"}
            </button>
          ))}
        </div>
      </header>
      {loading && <p className={styles.muted}>Loading…</p>}
      <ul className={styles.workouts}>
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" className={styles.workout} onClick={() => setOpen(open === a.id ? null : a.id)}>
              <span className={styles.wDate}>{new Date(`${a.date}T00:00:00Z`).toLocaleDateString("en-IE", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
              <span className={styles.wName}>{a.name}</span>
              <span className={styles.wFacts}>
                {a.distanceKm != null ? `${Math.round(a.distanceKm * 10) / 10} km` : ""} {a.durationMinutes != null ? `· ${a.durationMinutes} min` : ""}
              </span>
            </button>
            {open === a.id && (
              <dl className={`${styles.facts} ${styles.wDetail}`}>
                <div><dt>When</dt><dd>{longDate(a.date)}</dd></div>
                <div><dt>Sport</dt><dd>{a.sport}</dd></div>
                {a.elevationGainM != null && <div><dt>Climbing</dt><dd>{Math.round(a.elevationGainM)} m</dd></div>}
                {a.avgWatts != null && <div><dt>Average power</dt><dd>{Math.round(a.avgWatts)} W</dd></div>}
                {a.avgHeartrate != null && <div><dt>Average heart rate</dt><dd>{Math.round(a.avgHeartrate)} bpm</dd></div>}
                {a.tss != null && <div><dt>TSS</dt><dd>{Math.round(a.tss)}</dd></div>}
                {a.durationMinutes && a.distanceKm ? <div><dt>Average speed</dt><dd>{((a.distanceKm / a.durationMinutes) * 60).toFixed(1)} km/h</dd></div> : null}
                <div><dt>From</dt><dd>{a.source === "garmin" ? "Garmin" : "Strava"}</dd></div>
              </dl>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
