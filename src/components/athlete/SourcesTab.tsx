import { Card, useJson, type Activity } from "./shared";
import styles from "../../pages/AthletePage.module.css";

type History = Record<string, Record<string, unknown>>;

function ago(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "no data";
  const mins = Math.round((Date.now() - ms) / 60_000);
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

/** Where the numbers come from, and how fresh each source is. */
export default function SourcesTab() {
  const { data: health } = useJson<{ history: History }>("/api/health-data");
  const { data: acts } = useJson<{ activities: Activity[] }>("/api/activities");
  const { data: tp } = useJson<{ fetchedAt?: number; configured?: boolean }>("/api/trainingpeaks");
  const { data: summary } = useJson<{ bodyBattery?: { at?: string; date?: string } }>("/api/garmin-summary");

  const days = Object.keys(health?.history ?? {}).sort();
  const lastWith = (test: (k: string) => boolean) => days.filter((d) => Object.keys(health!.history[d]).some(test)).at(-1) ?? null;
  const garminDay = health ? lastWith((k) => k.startsWith("garmin_")) : null;
  const appleDay = health ? lastWith((k) => !k.startsWith("garmin_")) : null;
  const weightDay = health ? lastWith((k) => k === "weight_body_mass") : null;
  const bb = summary?.bodyBattery;
  const garminMs = bb?.date && bb.at ? Date.parse(`${bb.date}T${bb.at}:00`) : null;
  const sorted = [...(acts?.activities ?? [])].sort((a, b) => (b.startDate ?? b.date).localeCompare(a.startDate ?? a.date));
  const lastStrava = sorted.find((a) => a.source !== "garmin");
  const lastGarminActivity = sorted.find((a) => a.source === "garmin");

  const rows = [
    { name: "Garmin", what: "Sleep, HRV, readiness, Body Battery, stress, steps - synced every 15 minutes", last: garminMs ? ago(garminMs) : garminDay ?? "no data" },
    { name: "Strava", what: "Rides and other activities", last: lastStrava ? `${lastStrava.date} · ${lastStrava.name}` : "no data" },
    { name: "Garmin activities", what: "Sessions recorded on the watch that never reached Strava", last: lastGarminActivity ? lastGarminActivity.date : "none recently" },
    { name: "TrainingPeaks", what: "The plan's sessions, fitness, fatigue and form", last: tp?.configured ? ago(tp.fetchedAt ?? null) : "not connected" },
    { name: "Apple Health", what: "Weight, food and walking data, sent by Health Auto Export on your iPhone", last: appleDay ?? "no data" },
    { name: "Weight", what: "Last weigh-in received from Apple Health", last: weightDay ?? "no data" },
  ];

  return (
    <div className={styles.grid}>
      <Card title="Sources" source="Newest data received from each">
        <dl className={styles.facts}>
          {rows.map((r) => (
            <div key={r.name}>
              <dt>{r.name}<small>{r.what}</small></dt>
              <dd>{r.last}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
