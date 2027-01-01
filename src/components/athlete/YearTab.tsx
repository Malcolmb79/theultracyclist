import { useState } from "react";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { Bars, Card, isRide, mondayOf, useJson, type Activity } from "./shared";
import styles from "../../pages/AthletePage.module.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A year in rides: totals, month by month, and the standout days and weeks. */
export default function YearTab() {
  const thisYear = Number(irelandTodayDateStr().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const { data, loading } = useJson<{ activities: Activity[] }>(`/api/activities?since=${thisYear - 1}-01-01`);
  const rides = (data?.activities ?? []).filter((a) => isRide(a) && a.date.startsWith(String(year)));
  const first = [...(data?.activities ?? [])].sort((a, b) => a.date.localeCompare(b.date))[0];

  const sum = (pick: (a: Activity) => number | null) => rides.reduce((t, a) => t + (pick(a) ?? 0), 0);
  const km = sum((a) => a.distanceKm);
  const hrs = sum((a) => a.durationMinutes) / 60;
  const climb = sum((a) => a.elevationGainM);
  const byMonth = MONTHS.map((_, i) => rides.filter((a) => Number(a.date.slice(5, 7)) === i + 1).reduce((t, a) => t + (a.distanceKm ?? 0), 0));
  const longest = [...rides].sort((a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0))[0];
  const weeks = new Map<string, number>();
  for (const a of rides) weeks.set(mondayOf(a.date), (weeks.get(mondayOf(a.date)) ?? 0) + (a.distanceKm ?? 0));
  const bigWeek = [...weeks.entries()].sort((a, b) => b[1] - a[1])[0];
  const outdoor = rides.filter((a) => !/virtual/i.test(a.sport) && !/zwift/i.test(a.name)).reduce((t, a) => t + (a.distanceKm ?? 0), 0);

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.segmented}>
          {[thisYear - 1, thisYear].map((y) => (
            <button key={y} type="button" className={year === y ? styles.segOn : undefined} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      </div>
      {loading && <p className={styles.muted}>Loading…</p>}
      <div className={styles.grid}>
        <Card title={`${year} in rides`} source={first && first.date > `${year}-01-01` ? `Your site's activity list starts on ${first.date}, so earlier rides aren't counted` : "Strava rides, plus Garmin-only sessions"}>
          <p className={styles.big}>
            {Math.round(km).toLocaleString("en-IE")}
            <span>km</span>
          </p>
          <dl className={styles.facts}>
            <div><dt>Rides</dt><dd>{rides.length}</dd></div>
            <div><dt>Time riding</dt><dd>{Math.round(hrs)} h</dd></div>
            <div><dt>Climbing</dt><dd>{Math.round(climb).toLocaleString("en-IE")} m</dd></div>
            <div><dt>Outdoors / indoors</dt><dd>{Math.round(outdoor)} / {Math.round(km - outdoor)} km</dd></div>
          </dl>
        </Card>
        <Card title="Month by month" source="Ride km">
          <Bars values={byMonth} labels={MONTHS} className={() => styles.teal} height={140} />
        </Card>
        <Card title="Standouts">
          <dl className={styles.facts}>
            {longest && <div><dt>Longest ride<small>{longest.name} · {longest.date}</small></dt><dd>{Math.round(longest.distanceKm ?? 0)} km</dd></div>}
            {bigWeek && <div><dt>Biggest week<small>week of {bigWeek[0]}</small></dt><dd>{Math.round(bigWeek[1])} km</dd></div>}
            {rides.length > 0 && <div><dt>Average ride</dt><dd>{Math.round(km / rides.length)} km</dd></div>}
          </dl>
        </Card>
      </div>
    </>
  );
}
