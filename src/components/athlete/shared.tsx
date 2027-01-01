import { useEffect, useState } from "react";
import styles from "../../pages/AthletePage.module.css";

/** Shared pieces for the Athlete page's tabs. */

// One fetch per path per page load, shared between tabs.
const cache = new Map<string, Promise<unknown>>();
export function getJson<T>(path: string, fresh = false): Promise<T | null> {
  if (fresh || !cache.has(path)) {
    cache.set(
      path,
      fetch(path, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    );
  }
  return cache.get(path) as Promise<T | null>;
}

/** Loads a path once the tab is shown; null until it arrives. */
export function useJson<T>(path: string): { data: T | null; loading: boolean } {
  const [state, setState] = useState<{ data: T | null; loading: boolean }>({ data: null, loading: true });
  useEffect(() => {
    let cancelled = false;
    void getJson<T>(path).then((data) => !cancelled && setState({ data, loading: false }));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state;
}

export type Activity = {
  id: string;
  source?: string;
  sport: string;
  name: string;
  date: string;
  startDate?: string;
  durationMinutes: number | null;
  distanceKm: number | null;
  elevationGainM: number | null;
  avgWatts: number | null;
  avgHeartrate: number | null;
  tss: number | null;
};

export const isRide = (a: { sport: string }) => /ride|cycling/i.test(a.sport);

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IE", { day: "numeric", month: "short", timeZone: "UTC" });
}
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
export function hm(hours: number): string {
  const total = Math.round(hours * 60);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")}`;
}
export function signed(n: number): string {
  return `${n > 0 ? "+" : ""}${Math.round(n)}`;
}

export function light(readiness: number | null | undefined): "green" | "amber" | "red" | "none" {
  if (readiness == null) return "none";
  return readiness >= 75 ? "green" : readiness >= 50 ? "amber" : "red";
}

export function Bars({ values, labels, className, height = 90 }: { values: (number | null)[]; labels: string[]; className?: (i: number) => string; height?: number }) {
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <div className={styles.bars}>
      <div className={styles.barRow} style={{ height }}>
        {values.map((v, i) => (
          <div key={i} className={styles.barSlot} title={`${labels[i]}: ${v == null ? "no data" : Math.round(v * 10) / 10}`}>
            <div className={`${styles.bar} ${className?.(i) ?? ""}`} style={{ height: `${v == null ? 0 : Math.max(3, (v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      {labels.length > 0 && (
        <div className={styles.barAxis}>
          <span>{labels[0]}</span>
          <span>{labels[Math.floor(labels.length / 2)]}</span>
          <span>{labels[labels.length - 1]}</span>
        </div>
      )}
    </div>
  );
}

/** A line through the readings that exist; gaps are skipped, not drawn as zero. */
export function Line({ points, color = "#8fb0ff", height = 80 }: { points: { date: string; value: number | null }[]; color?: string; height?: number }) {
  const known = points.filter((p): p is { date: string; value: number } => p.value != null);
  if (known.length < 2) return <p className={styles.muted}>Not enough readings yet.</p>;
  const min = Math.min(...known.map((p) => p.value));
  const max = Math.max(...known.map((p) => p.value));
  const span = max - min || 1;
  const w = 300;
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * w;
  const y = (v: number) => height - 6 - ((v - min) / span) * (height - 12);
  const d = points
    .map((p, i) => (p.value == null ? null : `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`))
    .filter(Boolean)
    .join(" ");
  return (
    <div className={styles.bars}>
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={styles.lineChart} style={{ height }}>
        <polyline points={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className={styles.barAxis}>
        <span>{shortDate(points[0].date)}</span>
        <span>
          {Math.round(min * 10) / 10} – {Math.round(max * 10) / 10}
        </span>
        <span>{shortDate(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
}

export function Card({ title, pill, children, source }: { title: string; pill?: string; children: React.ReactNode; source?: string }) {
  return (
    <section className={styles.card}>
      <header className={styles.cardHead}>
        <h2>{title}</h2>
        {pill && <span className={styles.pill}>{pill}</span>}
      </header>
      {children}
      {source && <p className={styles.source}>{source}</p>}
    </section>
  );
}
