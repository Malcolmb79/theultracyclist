import type { WidgetDateRange } from "../../utils/dateRange";

export type Widget = {
  id: string;
  source: "strava" | "health" | "weather" | "garmin" | "trainingpeaks";
  metric: string;
  label: string;
  viewType: "stat" | "chart" | "timeline" | "ring" | "combo" | "rings" | "healthCalendar" | "caloriesBalance" | "macroSplit" | "allActivity" | "liveTracker" | "bodyBattery" | "batteryTimeline" | "sevenDayPlan" | "plannedVsActual" | "keyDates";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: string;
  /**
   * The window this widget draws. Absent, or id "inherit", means it follows
   * the default set for its page in Settings - which is what almost every
   * widget does, so it is stored only once a widget is given one of its own.
   */
  dateRange?: WidgetDateRange;
};

export const DEFAULT_WIDGET_WIDTH = 340;
export const DEFAULT_WIDGET_HEIGHT = 240;
// A stat widget is a label, a number and a date. At 240x160 that left a lot
// of empty card around three short lines, and there was no way to trim it.
// The floor is now roughly the size of the content itself; the chrome
// shrinks to match below about 190x130 (see the dense class in
// DashboardWidget).
export const MIN_WIDGET_WIDTH = 120;
export const MIN_WIDGET_HEIGHT = 80;

// Smaller sizing used when useIsMobile() is true, so widgets default to
// something that fits a phone screen without excessive scrolling, and can
// wrap multiple-per-row instead of each one claiming the full width.
export const MOBILE_DEFAULT_WIDGET_WIDTH = 160;
export const MOBILE_DEFAULT_WIDGET_HEIGHT = 140;
export const MOBILE_MIN_WIDGET_WIDTH = 140;
export const MOBILE_MIN_WIDGET_HEIGHT = 110;
// A widget already sized for desktop (e.g. a saved 340px-wide stat tile)
// gets visually capped down to this on mobile rather than staying at its
// desktop size - the saved value itself is untouched, so switching back to
// a wider screen restores it. Only applies to plain stat/ring/chart/
// timeline widgets; combo/rings need more room than this to render at all,
// so they keep their own (larger) minimum uncapped.
export const MOBILE_CAP_WIDTH = 220;
export const MOBILE_CAP_HEIGHT = 200;

export const DEFAULT_WIDGET_COLOR = "#2ee6a6";
// Halved along with the minimums. At 20px a widget near the 120px floor
// jumped nearly a fifth of its own width per step, which made fine sizing
// impossible. Existing layouts are unaffected because every multiple of 20
// is still a multiple of 10.
export const WIDGET_GRID_SIZE = 10;

// Special catalog entry: a single month calendar with Garmin readiness, HRV
// and sleep plus weight shown per day, rather than one metric per calendar
// the way Trends' calendar view works.
export const HEALTH_CALENDAR_ID = "garmin.healthCalendar";

// Special catalog entry: one live 0-100 energy level for the day from Garmin's
// own Body Battery, with a projection to bedtime (see utils/bodyBattery.ts).
export const BODY_BATTERY_ID = "garmin.bodyBattery";

// Garmin composites drawn from the garmin_* readings in the health history
// (see utils/garmin.ts): training load over readiness, and the four rings.
export const GARMIN_LOAD_READINESS_COMBO_ID = "garmin.loadReadinessCombo";
export const GARMIN_RINGS_ID = "garmin.sleepReadinessBatteryRings";
// Garmin's intraday Body Battery and stress chart; reads /api/garmin-timeline.
export const GARMIN_BATTERY_TIMELINE_ID = "garmin.bodyBatteryTimeline";

// Special catalog entry: dietary (consumed) vs active+basal (burned)
// energy for the day, side by side with the net difference - rather than
// two separate single-metric widgets the athlete has to compare by eye.
export const CALORIES_BALANCE_ID = "health.caloriesBalance";

// Special catalog entry: the season's Performance Management Chart
// (CTL/ATL/TSB, the standard Coggan fitness/fatigue/form trio) with the
// athlete's real ATP plan targets for CTL/TSB overlaid, rather than a raw
// per-metric series the way a normal catalog entry works.
export const PERFORMANCE_CHART_ID = "strava.performanceChart";

// Special catalog entry: current weather at the athlete's location (browser
// geolocation + Open-Meteo, no per-metric series).
export const WEATHER_ID = "weather.current";

// Special catalog entry: carbohydrate/fat/protein as shares of the day's
// energy, in one donut with the athlete's target split beside it - the
// separate "Protein vs goal"/"Carbs vs goal" widgets each answer whether one
// macro hit its number, never how the day actually divided up.
export const MACRO_SPLIT_ID = "health.macroSplit";

// Special catalog entry: the athlete's currently pasted Garmin LiveTrack
// session, embedded directly (see GarminLiveTrackCard.tsx and Settings) -
// no per-metric series, always offered regardless of connected data sources.
export const GARMIN_LIVETRACK_ID = "garmin.liveTrack";

// Special catalog entry: live ride telemetry from the athlete's own Edge
// 1040 Connect IQ app (see connectiq/edge-tracker), read from the same
// /api/live.json the public /live page uses - no per-metric series, and
// unrelated to the Strava/Garmin/Health fetches, which only see this ride
// after it has been saved and synced. Distinct from GARMIN_LIVETRACK_ID
// above, which embeds Garmin's own hosted LiveTrack page in an iframe and
// carries no performance data at all.
export const LIVE_TRACKER_ID = "garmin.liveTracker";

// Special catalog entry: every recorded session from every source, not just
// the bike rides the rest of the dashboard is built on - see
// api/_routes/activities.ts for why that filtering exists everywhere else.
export const ALL_ACTIVITY_ID = "activity.all";

// Special catalog entry: the TrainingPeaks plan for today and the six days
// after it, read from /api/trainingpeaks.
export const SEVEN_DAY_PLAN_ID = "trainingpeaks.sevenDayPlan";
// The training plan's FTP tests, rehearsals, phases and attempt date.
export const KEY_DATES_ID = "plan.keyDates";

// Special catalog entry: TrainingPeaks planned against done over the widget's
// date range, read from /api/trainingpeaks?from=&to=.
export const PLANNED_VS_ACTUAL_ID = "trainingpeaks.plannedVsActual";
