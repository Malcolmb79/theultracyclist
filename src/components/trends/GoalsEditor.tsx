import { useEffect, useState } from "react";
import type { Goals } from "./types";
import { useUnits } from "../../context/UnitsContext";
import { convertValueUnit } from "../../utils/units";
import styles from "./GoalsEditor.module.css";

interface GoalsEditorProps {
  goals: Goals;
  onSave: (goals: Goals) => Promise<void>;
}

const FIELDS: {
  key: keyof Goals;
  label: string;
  unit: string;
  dateKey?: keyof Goals;
  startKey?: keyof Goals;
}[] = [
  // A target with a date can be judged on whether it is on track; one without
  // can only be judged on whether it has been reached. The date is what makes
  // the progress views answer "will I get there" instead of "am I there yet".
  // Weight can also start on a chosen day, so a new goal is measured from
  // where it began rather than from the oldest reading on record.
  {
    key: "weightKg",
    label: "Weight target",
    unit: "kg",
    dateKey: "weightTargetDate",
    startKey: "weightStartDate",
  },
  {
    key: "ftpTargetWatts",
    label: "FTP target",
    unit: "W",
    dateKey: "ftpTargetDate",
  },
  // Runs 1 January to 31 December, so it needs no dates of its own.
  { key: "yearDistanceKm", label: "Cycling distance — this year", unit: "km" },
  // One sleep target, per night. A weekly figure was offered alongside it and
  // was the wrong shape for the question: what is wanted is the nightly target
  // read over a week, not a separate weekly total to keep in step with it.
  { key: "sleepHours", label: "Sleep target — per night", unit: "h" },
  { key: "proteinG", label: "Protein target", unit: "g" },
  { key: "fatG", label: "Fat target", unit: "g" },
  { key: "carbsG", label: "Carb target", unit: "g" },
  {
    key: "calorieGoalTrainingDay",
    label: "Calories - training day",
    unit: "kcal",
  },
  { key: "calorieGoalRestDay", label: "Calories - rest day", unit: "kcal" },
];

// Weight and distance have an imperial/metric split; the rest (h, g, kcal)
// have no equivalent and are always stored/shown as-is.
const CONVERTIBLE_KEYS = new Set<keyof Goals>(["weightKg", "yearDistanceKm"]);

export default function GoalsEditor({ goals, onSave }: GoalsEditorProps) {
  const { system } = useUnits();
  const [draft, setDraft] = useState<Goals>(goals);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(goals), [goals]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.editor}>
      <h3 className={styles.title}>Goals</h3>
      <p className={styles.hint}>
        Training days are detected automatically from Strava rides and Garmin
        activity.
      </p>
      {FIELDS.map(({ key, label, unit, dateKey, startKey }) => {
        const convertible = CONVERTIBLE_KEYS.has(key);
        const displayUnit = convertible
          ? convertValueUnit(1, unit, system).unit
          : unit;
        const stored = draft[key] as number | undefined;
        const displayValue =
          convertible && stored != null
            ? Math.round(convertValueUnit(stored, unit, system).value * 10) / 10
            : stored;

        const handleChange = (inputValue: string) => {
          if (inputValue === "") {
            setDraft((d) => ({ ...d, [key]: undefined }));
            return;
          }
          const entered = Number(inputValue);
          const nextStored = convertible
            ? convertValueUnit(entered, displayUnit, "metric").value
            : entered;
          setDraft((d) => ({ ...d, [key]: nextStored }));
        };

        const setDate = (k: keyof Goals, value: string) =>
          setDraft((d) => ({ ...d, [k]: value || undefined }));
        const startDate = startKey
          ? (draft[startKey] as string | undefined)
          : undefined;
        const endDate = dateKey
          ? (draft[dateKey] as string | undefined)
          : undefined;

        return (
          <div key={key}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{label}</span>
              <div className={styles.inputRow}>
                <input
                  type="number"
                  className={styles.input}
                  value={displayValue ?? ""}
                  onChange={(e) => handleChange(e.target.value)}
                />
                <span className={styles.unit}>{displayUnit}</span>
                {/* Optional: a target with no date is still a target, it just
                  can't be paced. */}
                {dateKey && !startKey && (
                  <input
                    type="date"
                    className={styles.dateInput}
                    aria-label={`${label} date`}
                    value={(draft[dateKey] as string | undefined) ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        [dateKey]: e.target.value || undefined,
                      }))
                    }
                  />
                )}
              </div>
            </label>
            {startKey && dateKey && (
              <div className={styles.dateRow}>
                <label className={styles.dateLabel}>
                  From
                  <input
                    type="date"
                    className={styles.dateInput}
                    aria-label={`${label} start date`}
                    value={startDate ?? ""}
                    max={endDate}
                    onChange={(e) => setDate(startKey, e.target.value)}
                  />
                </label>
                <label className={styles.dateLabel}>
                  By
                  <input
                    type="date"
                    className={styles.dateInput}
                    aria-label={`${label} date`}
                    value={endDate ?? ""}
                    min={startDate}
                    onChange={(e) => setDate(dateKey, e.target.value)}
                  />
                </label>
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className={styles.saveButton}
        onClick={handleSave}
        disabled={saving}
      >
        {saving ? "Saving…" : "Save goals"}
      </button>
    </div>
  );
}
