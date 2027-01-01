import { PLAN_KEY_DATES, RACE_KM, RACE_PACING, RECORD_TO_BEAT } from "../../data/planKeyDates";
import { irelandTodayDateStr } from "../../utils/irelandDate";
import { Card, daysBetween, longDate, shortDate, useJson } from "./shared";
import styles from "../../pages/AthletePage.module.css";

type Fitness = { ftpWatts: number | null; weightKg: number | null; fitnessCtl: number | null; formTsb: number | null };

const hours = (hms: string) => {
  const [h, m, s] = hms.split(":").map(Number);
  return h + m / 60 + s / 3600;
};

export default function RaceTab() {
  const { data: f } = useJson<Fitness>("/api/race-fitness");
  const today = irelandTodayDateStr();
  const race = PLAN_KEY_DATES.find((d) => d.kind === "race")!;
  const ftp = f?.ftpWatts ?? null;
  const tests = PLAN_KEY_DATES.filter((d) => d.ftp);
  const speed = RACE_KM / hours(RECORD_TO_BEAT);

  return (
    <div className={styles.grid}>
      <Card title="The attempt" pill={shortDate(race.date)} source="Your training plan">
        <p className={styles.big}>
          {Math.max(0, daysBetween(today, race.date))}
          <span>days</span>
        </p>
        <p className={styles.line}>{race.title}. {longDate(race.date)}.</p>
        <dl className={styles.facts}>
          <div><dt>Distance<small>Malin Head to Mizen Head</small></dt><dd>{RACE_KM} km</dd></div>
          <div><dt>Record to beat<small>elapsed time, stops included</small></dt><dd>{RECORD_TO_BEAT}</dd></div>
          <div><dt>Average needed<small>including stops</small></dt><dd>{speed.toFixed(1)} km/h</dd></div>
          <div><dt>Stops<small>all of them together</small></dt><dd>under 45 min</dd></div>
        </dl>
      </Card>

      <Card title="Pacing" pill={ftp ? `FTP ${ftp} W` : undefined} source="Plan targets at today's FTP - final targets come from the 23 Jun test">
        <dl className={styles.facts}>
          {RACE_PACING.map((p) => (
            <div key={p.from}>
              <dt>{p.from}<small>{p.pct[0]}-{p.pct[1]}% of FTP · {p.cap}</small></dt>
              <dd>{ftp ? `${Math.round((ftp * p.pct[0]) / 100)}-${Math.round((ftp * p.pct[1]) / 100)} W` : "–"}</dd>
            </div>
          ))}
          <div><dt>Whole ride<small>intensity factor 0.65-0.70, fade no more than 10%</small></dt><dd>{ftp ? `${Math.round(ftp * 0.65)}-${Math.round(ftp * 0.7)} W NP` : "–"}</dd></div>
        </dl>
      </Card>

      <Card title="FTP checkpoints" pill={ftp ? `Now ${ftp} W` : undefined} source="Base / target / stretch, from the plan">
        <dl className={styles.facts}>
          {tests.map((t) => {
            const [base, target, stretch] = t.ftp!;
            const past = t.date < today;
            return (
              <div key={t.date} className={past ? styles.dim : undefined}>
                <dt>{t.title}<small>{longDate(t.date)}</small></dt>
                <dd>{base} / {target} / {stretch} W</dd>
              </div>
            );
          })}
        </dl>
        {ftp && <p className={styles.advice}>Today's FTP of {ftp} W is {Math.round((ftp / tests.at(-1)!.ftp![1]) * 100)}% of the 280 W target for June.</p>}
      </Card>

      <Card title="Key dates" source="Your training plan">
        <dl className={styles.facts}>
          {PLAN_KEY_DATES.filter((d) => d.date >= today).map((d) => (
            <div key={`${d.date}-${d.title}`}>
              <dt>{d.title}<small>{d.detail}</small></dt>
              <dd>{shortDate(d.date)} · {daysBetween(today, d.date)} d</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
