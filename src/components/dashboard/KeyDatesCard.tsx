import { irelandTodayDateStr } from "../../utils/irelandDate";
import { PLAN_KEY_DATES, type KeyDateKind } from "../../data/planKeyDates";
import styles from "./KeyDatesCard.module.css";

/**
 * The training plan's key dates: the next one large with a countdown, the
 * rest of what's ahead underneath, and the most recent one that has passed
 * dimmed at the top so the list shows where the plan has got to.
 */

const KIND_LABEL: Record<KeyDateKind, string> = {
  test: "FTP test",
  rehearsal: "Rehearsal",
  phase: "Phase",
  goal: "Checkpoint",
  race: "Attempt",
};

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function countdown(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 14) return `In ${days} days`;
  const weeks = Math.floor(days / 7);
  const rest = days % 7;
  return `In ${weeks} week${weeks === 1 ? "" : "s"}${rest ? ` ${rest} day${rest === 1 ? "" : "s"}` : ""}`;
}

export default function KeyDatesCard() {
  const today = irelandTodayDateStr();
  const upcoming = PLAN_KEY_DATES.filter((d) => d.date >= today);
  const lastPassed = PLAN_KEY_DATES.filter((d) => d.date < today).at(-1);
  const [next, ...later] = upcoming;

  if (!next) return <p className={styles.note}>Every key date in the plan has passed.</p>;
  const race = PLAN_KEY_DATES.find((d) => d.kind === "race");

  return (
    <div className={styles.card}>
      <div className={styles.next}>
        <span className={`${styles.kind} ${styles[next.kind]}`}>{KIND_LABEL[next.kind]} · {shortDate(next.date)}</span>
        <span className={styles.nextTitle}>{next.title}</span>
        <span className={styles.countdown}>{countdown(daysBetween(today, next.date))}</span>
        {next.detail && <span className={styles.detail}>{next.detail}</span>}
      </div>

      <ol className={styles.list}>
        {lastPassed && (
          <li className={`${styles.row} ${styles.passed}`}>
            <span className={styles.date}>{shortDate(lastPassed.date)}</span>
            <span className={styles.title}>{lastPassed.title}</span>
            <span className={styles.facts}>done</span>
          </li>
        )}
        {later.map((d) => (
          <li key={`${d.date}-${d.title}`} className={styles.row} title={d.detail}>
            <span className={styles.date}>{shortDate(d.date)}</span>
            <span className={styles.title}>
              <span className={`${styles.dot} ${styles[d.kind]}`} aria-hidden="true" />
              {d.title}
            </span>
            <span className={styles.facts}>{daysBetween(today, d.date)} d</span>
          </li>
        ))}
      </ol>

      {race && race !== next && <p className={styles.total}>{daysBetween(today, race.date)} days to the attempt</p>}
    </div>
  );
}
