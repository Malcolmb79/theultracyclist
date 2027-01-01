import { useEffect, useState } from "react";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { PLAN_KEY_DATES, RECORD_TO_BEAT } from "../../data/planKeyDates";
import { addDays, Bars, daysBetween, getJson, hm, isRide, light, longDate, mondayOf, shortDate, signed, type Activity } from "./shared";
import styles from "../../pages/AthletePage.module.css";

type Fitness = {
  formTsb: number | null;
  readiness: number | null;
  hrvMs: number | null;
  hrvWeeklyMs: number | null;
  restingHeartRate: number | null;
  sleepHours: number | null;
  sleepScore: number | null;
  bodyBattery: number | null;
};
type Summary = { history: { date: string; readiness: number | null }[] };
type Data = { fitness: Fitness | null; summary: Summary | null; activities: Activity[] };

const WEEKS_SHOWN = 16;

// The plan's daily readiness traffic light: green 75+, amber 50-74, red under 50.
const HEADLINE = {
  green: "Good to train as planned.",
  amber: "Ride the plan, but hold back.",
  red: "Go easy today.",
  none: "No readiness reading yet.",
};
const ADVICE = {
  green: "Readiness 75+: the full session as written.",
  amber: "Readiness 50-74: do the key session, drop one interval, ride the bottom of each range.",
  red: "Readiness under 50: swap the session for 45 min Z1 or a day off. Don't make it up later.",
  none: "",
};

export default function TodayTab() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = (fresh: boolean) =>
      Promise.all([
        getJson<Fitness>("/api/race-fitness", fresh),
        getJson<Summary>("/api/garmin-summary", fresh),
        getJson<{ activities: Activity[] }>("/api/activities", fresh),
      ]).then(([fitness, summary, acts]) => {
        if (cancelled) return;
        if (!fitness && !summary && !acts) setError("Couldn't load your data - check your connection.");
        else setData({ fitness, summary, activities: acts?.activities ?? [] });
      });
    void load(false);
    // Garmin syncs every 15 minutes; a page left open keeps up with it.
    const interval = setInterval(() => void load(true), 5 * 60_000);
    const onVisible = () => document.visibilityState === "visible" && void load(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const today = irelandTodayDateStr();
  if (error) return <p className={styles.error}>{error}</p>;
  if (!data) return <p className={styles.message}>Loading your data…</p>;

  const f = data.fitness;
  const tl = light(f?.readiness);
  const history = [...(data.summary?.history ?? [])].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const acts = [...data.activities].sort((a, b) => b.date.localeCompare(a.date));
  const last = acts[0];
  const lastEight = acts.slice(0, 8).reverse();

  const thisMonday = mondayOf(today);
  const weeks = Array.from({ length: WEEKS_SHOWN }, (_, i) => addDays(thisMonday, -7 * (WEEKS_SHOWN - 1 - i)));
  const kmByWeek = new Map<string, number>();
  for (const a of acts) if (isRide(a) && a.distanceKm) kmByWeek.set(mondayOf(a.date), (kmByWeek.get(mondayOf(a.date)) ?? 0) + a.distanceKm);
  const weekKm = kmByWeek.get(thisMonday) ?? 0;
  const weekRides = acts.filter((a) => isRide(a) && a.date >= thisMonday).length;

  const race = PLAN_KEY_DATES.find((d) => d.kind === "race");
  const nextKey = PLAN_KEY_DATES.find((d) => d.date >= today && d.kind !== "race");
  const planStart = PLAN_KEY_DATES[0]?.date;
  const planDone = race && planStart ? Math.min(1, Math.max(0, daysBetween(planStart, today) / daysBetween(planStart, race.date))) : 0;

  const sub = [
    f?.hrvMs != null && `HRV ${f.hrvMs} ms`,
    f?.sleepHours != null && `Slept ${hm(f.sleepHours)}`,
    f?.formTsb != null && `Form ${signed(f.formTsb)}`,
  ].filter(Boolean);

  return (
    <>
      <h1 className={styles.headline}>
        {HEADLINE[tl]} {f?.readiness != null && <span className={`${styles.accent} ${styles[tl]}`}>Readiness is {f.readiness}.</span>}
      </h1>
      {sub.length > 0 && <p className={styles.sub}>{sub.join("  /  ")}</p>}

      <div className={styles.grid}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2>Readiness</h2>
            {history.at(-1) && <span className={styles.pill}>{shortDate(history.at(-1)!.date)}</span>}
          </header>
          <div className={styles.readiness}>
            <div className={`${styles.ring} ${styles[tl]}`} style={{ ["--p" as string]: `${f?.readiness ?? 0}` }}>
              <span className={styles.ringValue}>{f?.readiness ?? "–"}</span>
              <span className={styles.ringLabel}>of 100</span>
            </div>
            <dl className={styles.facts}>
              {f?.hrvMs != null && <div><dt>HRV<small>overnight · 7-day {f.hrvWeeklyMs ?? "–"}</small></dt><dd>{f.hrvMs} ms</dd></div>}
              {f?.restingHeartRate != null && <div><dt>Resting heart rate</dt><dd>{f.restingHeartRate} bpm</dd></div>}
              {f?.sleepHours != null && <div><dt>Sleep<small>{f.sleepScore != null ? `score ${f.sleepScore}` : ""}{f.sleepHours < 7 ? " · under 7 h" : ""}</small></dt><dd>{hm(f.sleepHours)}</dd></div>}
              {f?.formTsb != null && <div><dt>Form (TSB)<small>fitness minus fatigue</small></dt><dd>{signed(f.formTsb)}</dd></div>}
              {f?.bodyBattery != null && <div><dt>Body Battery</dt><dd>{f.bodyBattery}</dd></div>}
            </dl>
          </div>
          {ADVICE[tl] && <p className={styles.advice}>{ADVICE[tl]}</p>}
          {history.length > 1 && (
            <>
              <p className={styles.caption}>Last {history.length} days</p>
              <Bars values={history.map((h) => h.readiness)} labels={history.map((h) => shortDate(h.date))} className={(i) => styles[light(history[i].readiness)]} />
            </>
          )}
          <p className={styles.source}>Garmin · TrainingPeaks</p>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2>Last workout</h2>
            {last && <span className={styles.pill}>{shortDate(last.date)}</span>}
          </header>
          {last ? (
            <>
              <p className={styles.big}>
                {last.distanceKm != null ? Math.round(last.distanceKm * 10) / 10 : last.durationMinutes}
                <span>{last.distanceKm != null ? "km" : "min"}</span>
              </p>
              <p className={styles.line}>
                {[last.name, last.durationMinutes != null && `${last.durationMinutes} min`, last.elevationGainM != null && `${Math.round(last.elevationGainM)} m climbing`].filter(Boolean).join(" / ")}
              </p>
              <dl className={styles.facts}>
                {last.avgWatts != null && <div><dt>Average power</dt><dd>{Math.round(last.avgWatts)} W</dd></div>}
                {last.avgHeartrate != null && <div><dt>Average heart rate</dt><dd>{Math.round(last.avgHeartrate)} bpm</dd></div>}
                {last.tss != null && <div><dt>Training stress (TSS)</dt><dd>{Math.round(last.tss)}</dd></div>}
              </dl>
              <p className={styles.caption}>Your last {lastEight.length} sessions, minutes</p>
              <Bars values={lastEight.map((a) => a.durationMinutes)} labels={lastEight.map((a) => shortDate(a.date))} className={() => styles.gold} />
            </>
          ) : (
            <p className={styles.message}>No activities yet.</p>
          )}
          <p className={styles.source}>Strava and Garmin activities</p>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2>This week</h2>
            <span className={styles.pill}>Week of {shortDate(thisMonday)}</span>
          </header>
          <p className={styles.big}>
            {Math.round(weekKm)}
            <span>km so far</span>
          </p>
          <p className={styles.line}>
            {weekRides} ride{weekRides === 1 ? "" : "s"} since Monday
          </p>
          <p className={styles.caption}>Ride km, last {WEEKS_SHOWN} weeks</p>
          <Bars values={weeks.map((w) => kmByWeek.get(w) ?? 0)} labels={weeks.map(shortDate)} className={(i) => (i === weeks.length - 1 ? styles.teal : styles.tealDim)} />
          <p className={styles.source}>Rides only, Monday to Sunday</p>
        </section>

        {race && planStart && (
          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h2>Race countdown</h2>
              <span className={styles.pill}>{shortDate(race.date)}</span>
            </header>
            <p className={styles.big}>
              {Math.max(0, daysBetween(today, race.date))}
              <span>days</span>
            </p>
            <p className={styles.line}>
              {race.title}, {longDate(race.date)}. Target under {RECORD_TO_BEAT}.
            </p>
            {nextKey && (
              <p className={styles.next}>
                Next: <strong>{nextKey.title}</strong> · {shortDate(nextKey.date)} · in {daysBetween(today, nextKey.date)} days
              </p>
            )}
            <p className={styles.caption}>Through the plan</p>
            <div className={styles.progress}>
              <div className={styles.progressFill} style={{ width: `${planDone * 100}%` }} />
              {PLAN_KEY_DATES.filter((d) => d.kind === "phase").map((d) => (
                <span
                  key={d.date}
                  className={styles.phaseTick}
                  style={{ left: `${(daysBetween(planStart, d.date) / daysBetween(planStart, race.date)) * 100}%` }}
                  title={`${d.title} · ${shortDate(d.date)}`}
                />
              ))}
            </div>
            <p className={styles.source}>Your training plan</p>
          </section>
        )}
      </div>
    </>
  );
}
