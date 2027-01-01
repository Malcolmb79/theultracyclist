import { useState } from "react";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { addDays, Card, Line, useJson } from "./shared";
import styles from "../../pages/AthletePage.module.css";

type History = Record<string, Record<string, { value: number; unit: string }>>;

const METRICS: { key: string; title: string; unit: string; color: string; better: "up" | "down"; scale?: (v: number, unit: string) => number; digits?: number }[] = [
  { key: "garmin_training_readiness", title: "Training readiness", unit: "", color: "#7be07f", better: "up" },
  { key: "garmin_hrv", title: "HRV (overnight)", unit: " ms", color: "#8fb0ff", better: "up" },
  { key: "garmin_resting_hr", title: "Resting heart rate", unit: " bpm", color: "#ff9d7a", better: "down" },
  { key: "garmin_sleep_hours", title: "Sleep", unit: " h", color: "#b79cff", better: "up", digits: 1 },
  { key: "garmin_sleep_score", title: "Sleep score", unit: "", color: "#b79cff", better: "up" },
  { key: "garmin_body_battery_wake", title: "Body Battery at wake", unit: "", color: "#3fd6c0", better: "up" },
  { key: "garmin_stress", title: "Stress (day average)", unit: "", color: "#ffc15e", better: "down" },
  {
    key: "weight_body_mass",
    title: "Weight",
    unit: " kg",
    color: "#f5d547",
    better: "down",
    digits: 1,
    scale: (v, unit) => (/lb/i.test(unit) ? v * 0.45359237 : v),
  },
];

const RANGES = [30, 90, 120] as const;

/** Each Garmin and Apple Health trend over 30, 90 or 120 days, with recent averages. */
export default function HealthTab() {
  const { data, loading } = useJson<{ history: History }>("/api/health-data");
  const [days, setDays] = useState<(typeof RANGES)[number]>(90);
  const today = irelandTodayDateStr();
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
  const h = data?.history ?? {};

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.segmented}>
          {RANGES.map((r) => (
            <button key={r} type="button" className={days === r ? styles.segOn : undefined} onClick={() => setDays(r)}>
              {r} days
            </button>
          ))}
        </div>
      </div>
      {loading && <p className={styles.muted}>Loading…</p>}
      <div className={styles.grid}>
        {METRICS.map((m) => {
          const points = dates.map((date) => {
            const r = h[date]?.[m.key];
            return { date, value: r ? (m.scale ? m.scale(r.value, r.unit) : r.value) : null };
          });
          const known = points.filter((p) => p.value != null) as { date: string; value: number }[];
          if (known.length === 0) return null;
          const avg = (n: number) => {
            const recent = known.filter((p) => p.date > addDays(today, -n));
            return recent.length ? recent.reduce((t, p) => t + p.value, 0) / recent.length : null;
          };
          const fmt = (v: number | null) => (v == null ? "–" : `${(Math.round(v * 10 ** (m.digits ?? 0)) / 10 ** (m.digits ?? 0)).toString()}${m.unit}`);
          const latest = known.at(-1)!;
          const a7 = avg(7);
          const a30 = avg(30);
          const trend = a7 != null && a30 != null ? a7 - a30 : null;
          const good = trend != null && trend !== 0 && (m.better === "up" ? trend > 0 : trend < 0);
          return (
            <Card key={m.key} title={m.title} pill={`Latest ${fmt(latest.value)}`}>
              <Line points={points} color={m.color} />
              <dl className={styles.facts}>
                <div><dt>7-day average</dt><dd>{fmt(a7)}</dd></div>
                <div>
                  <dt>30-day average</dt>
                  <dd>
                    {fmt(a30)}
                    {trend != null && Math.abs(trend) > 0.05 && <span className={good ? styles.good : styles.bad}> {trend > 0 ? "▲" : "▼"}</span>}
                  </dd>
                </div>
              </dl>
            </Card>
          );
        })}
      </div>
    </>
  );
}
