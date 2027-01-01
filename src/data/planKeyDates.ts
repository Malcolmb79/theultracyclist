/**
 * The key dates of the athlete's approved training plan ("600 km WUCA Record
 * Training Plan", v1, 15 Oct 2026): FTP tests, rehearsal rides, phase starts,
 * the weight checkpoint and the attempt itself. Entered by hand from the plan,
 * like the ATP weeks in api/_lib/atpPlan.ts - update this list if the plan's
 * dates change.
 */

export type KeyDateKind = "test" | "rehearsal" | "phase" | "goal" | "race";

export type KeyDate = {
  date: string; // YYYY-MM-DD
  kind: KeyDateKind;
  title: string;
  /** One short line on what the day asks for. */
  detail?: string;
  /** FTP tests: the plan's base / target / stretch checkpoint, in watts. */
  ftp?: [number, number, number];
};

/** The attempt's pacing, from the plan: % of FTP by time into the ride. */
export const RACE_PACING = [
  { from: "0-3 h", pct: [68, 75] as [number, number], cap: "cap 80% on climbs, HR at or below the top of Z2" },
  { from: "3-12 h", pct: [65, 72] as [number, number], cap: "cap 85% on climbs" },
  { from: "12 h to finish", pct: [60, 68] as [number, number], cap: "never above FTP" },
];
export const RACE_KM = 567.6;
export const RECORD_TO_BEAT = "19:30:00";

export const PLAN_KEY_DATES: KeyDate[] = [
  { date: "2026-10-19", kind: "phase", title: "Winter base & strength begins", detail: "Aerobic base, sweet spot, heavy strength 2x a week" },
  { date: "2026-12-16", kind: "test", title: "FTP test 1", detail: "Checkpoint 245 / 250 / 258 W", ftp: [245, 250, 258] },
  { date: "2027-02-01", kind: "phase", title: "Build begins", detail: "Threshold, VO2 every third week, durability" },
  { date: "2027-02-03", kind: "test", title: "FTP test 2", detail: "Checkpoint 252 / 260 / 272 W - under 265 W: switch to the 280 W track", ftp: [252, 260, 272] },
  { date: "2027-03-17", kind: "test", title: "FTP test 3", detail: "Checkpoint 256 / 267 / 280 W", ftp: [256, 267, 280] },
  { date: "2027-04-15", kind: "goal", title: "Weight checkpoint", detail: "About 63.5-64 kg by mid-April, then maintenance" },
  { date: "2027-04-26", kind: "phase", title: "Ultra-specific begins", detail: "Race pace, back-to-backs, fuelling 80-90 g/h, night riding" },
  { date: "2027-04-28", kind: "test", title: "FTP test 4", detail: "Checkpoint 260 / 273 / 288 W - under 278 W: stretch target off", ftp: [260, 273, 288] },
  { date: "2027-05-08", kind: "rehearsal", title: "200 km rehearsal", detail: "Race pace, full fuelling plan" },
  { date: "2027-05-22", kind: "rehearsal", title: "300 km rehearsal", detail: "04:00 start" },
  { date: "2027-06-12", kind: "rehearsal", title: "400 km rehearsal", detail: "Longest ride of the plan, then a recovery week" },
  { date: "2027-06-23", kind: "test", title: "FTP test 5", detail: "Checkpoint 265 / 280 / 300 W - sets the final pacing targets", ftp: [265, 280, 300] },
  { date: "2027-06-28", kind: "phase", title: "Taper begins", detail: "Volume -29% / -42% / -60% over three weeks" },
  { date: "2027-07-17", kind: "race", title: "WUCA Ireland N-S record attempt", detail: "Malin Head to Mizen Head, 567.6 km - under 19h 30m" },
];
