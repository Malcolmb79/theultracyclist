import type { VercelRequest, VercelResponse } from "@vercel/node";
import { anthropicFailure, failureReason } from "../_lib/anthropicError.js";
import { requirePasskeySession } from "../_lib/session.js";
import { irelandTimeContext } from "../_lib/timeContext.js";
import { DATA_SEMANTICS, LANGUAGE_STYLE, READING_HONESTY, TRAININGPEAKS_PRECEDENCE, TRAININGPEAKS_SOLE_SOURCE, garminSnapshotLines, planContext, trainingPeaksLines } from "../_lib/coachContext.js";
import { getCoachBaseline, readPlanSection, type CoachBaseline } from "../_lib/coachBaseline.js";
import { bodyBatteryDay, fetchGarminDays, latestGarminReadings, type GarminReadings } from "../_lib/garminReadings.js";
import { fetchStravaRides } from "./strava-activities.js";
import { fetchHealthHistory } from "./health-data.js";
import { convertHealthHistory, type UnitSystem } from "../_lib/units.js";
import { searchKnowledge } from "../_lib/coachKnowledge.js";
import { summariseWidget } from "../_lib/widgetSummary.js";
import { computeChatContext } from "../_lib/coachSnapshot.js";
import { fetchTrainingPeaksData, forgetTrainingPeaksCache, type TrainingPeaksData } from "./trainingpeaks.js";
import {
  createTrainingPeaksWorkout,
  deleteTrainingPeaksWorkout,
  updateTrainingPeaksWorkout,
  TP_SPORTS,
  type TpSport,
  type TpWorkoutInput,
} from "../_lib/trainingPeaks.js";
import { fetchCoachingSettings } from "./coaching-settings.js";
import { computeTss } from "../_lib/tss.js";
import { computeFitnessSeries } from "../_lib/fitness.js";
import { irelandTodayDateStr, irelandDateStr } from "../_lib/timeContext.js";
import { getAtpWeekFor } from "../_lib/atpPlan.js";
import {
  listPlannedWorkouts,
  createPlannedWorkout,
  updatePlannedWorkout,
  deletePlannedWorkout,
  type PlannedWorkout,
} from "../_lib/plannedWorkouts.js";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-haiku-4-5-20251001";
const MAX_HISTORY = 20;
const MAX_TOOL_ROUNDS = 5; // bounds worst-case latency/cost of the tool-use loop below.

export type ChatMessage = { role: "user" | "assistant"; content: string };

// Garmin readings, each with the day it belongs to (YYYY-MM-DD, Irish): they
// sync at different times, so the coach is told to name the day whenever a
// reading isn't today's, and cannot do that without knowing which it has.
export type ChatContext = GarminReadings & {
  weeklyDistanceKm: number | null;
  weeklyTargetKm: number | null;
  phase: "build" | "recovery" | "taper" | null;
  customRules: string | null;
  hasRiddenToday: boolean;
  todayDistanceKm: number | null;
  // Every target the athlete has set (weight, FTP, sleep, macros, calories),
  // plus the profile figures behind them. In the prompt rather than behind a
  // tool: they are a handful of numbers, they are needed for anything shaped
  // like "how am I tracking", and a tool the coach forgets to call is how it
  // ended up asking for a target it already had.
  goals?: GoalTargets;
  heightCm?: number | null;
  weeklyTargetHours?: number | null;
  ftpWatts?: number | null;
  /** Which system the athlete reads in - everything spoken should match it. */
  unitSystem?: "metric" | "imperial";
  /** Latest body weight already converted to kg, whatever the export stored. */
  latestWeightKg?: number | null;
};

export type GoalTargets = {
  weightKg?: number;
  weightTargetDate?: string;
  weightStartDate?: string;
  yearDistanceKm?: number;
  sleepHours?: number;
  ftpTargetWatts?: number;
  ftpTargetDate?: string;
  proteinG?: number;
  fatG?: number;
  carbsG?: number;
  calorieGoalTrainingDay?: number;
  calorieGoalRestDay?: number;
};

type TextBlock = { type: "text"; text: string };
type ToolUseBlock = { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };
type ToolResultBlock = { type: "tool_result"; tool_use_id: string; content: string };
type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

type AnthropicMessage = { role: "user" | "assistant"; content: string | ContentBlock[] };

function isTextBlock(block: ContentBlock): block is TextBlock {
  return block.type === "text";
}

function isToolUseBlock(block: ContentBlock): block is ToolUseBlock {
  return block.type === "tool_use";
}

/**
 * The athlete's chosen system, defaulting to metric - kg and km - when nothing
 * has been set. Everything read out of storage passes through this so the coach
 * speaks one system consistently.
 */
async function preferredUnitSystem(): Promise<UnitSystem> {
  const settings = await fetchCoachingSettings();
  return settings.unitSystem === "imperial" ? "imperial" : "metric";
}

// Tools give the model on-demand access to full historical data instead of
// relying on the single latest-value snapshot baked into the system prompt.
const TOOLS = [
  {
    name: "get_garmin_history",
    description:
      "Fetch daily Garmin history, newest first: Training Readiness and what is holding it back (each factor " +
      "0-100, where 100 means it is not dragging the score down), recovery time, sleep score with hours, need " +
      "and stages, overnight HRV with its 7-day average and status, resting heart rate, Body Battery (at wake, " +
      "high, low, charged, drained, latest), average stress, training load, 7-day acute load, activity minutes " +
      "and steps. Use this whenever the athlete asks about a trend, a past date, or anything beyond the latest " +
      "readings already in the snapshot.",
    input_schema: {
      type: "object",
      properties: {
        days: {
          type: "number",
          description: "How many days of history to fetch. Defaults to 21 if omitted.",
        },
      },
    },
  },
  {
    name: "get_body_battery_day",
    description:
      "One day's Body Battery timeline from Garmin: the battery and average stress hour by hour, minutes spent " +
      "in each stress band, the sleep window, and each activity with its training load and how much Body " +
      "Battery it cost. Use this for how a particular ride or day drained the athlete, when their energy dipped, " +
      "or how stressful a day was. Covers the last 7 days only.",
    input_schema: {
      type: "object",
      properties: {
        date: { type: "string", description: "YYYY-MM-DD. Omit for today." },
      },
    },
  },
  {
    name: "get_rides",
    description:
      "Fetch the athlete's most recent Strava rides: distance, moving time, average/weighted power, heart " +
      "rate, relative effort, elevation profile, and Training Stress Score (tss - null on a ride with no " +
      "power data or if FTP isn't set). Use this for questions about specific rides, recent training volume, " +
      "power/pacing patterns, or TSS - sum the tss field across rides in range for a weekly/period total.",
    input_schema: {
      type: "object",
      properties: {
        count: {
          type: "number",
          description:
            "How many of the most recent rides to fetch. Defaults to 6 if omitted; pass a higher number " +
            "for a longer look-back (e.g. 30 for the last month of rides).",
        },
      },
    },
  },
  {
    name: "get_trainingpeaks",
    description:
      "Get the athlete's data straight from TrainingPeaks: their real CTL/ATL/TSB, their Annual Training " +
      "Plan week by week, and their planned and completed workouts with real planned TSS. THIS IS THE " +
      "SOURCE OF TRUTH. Where it disagrees with get_fitness or the dashboard, TrainingPeaks is correct and " +
      "you should quote it - the app's own CTL is built only from Strava rides that recorded power, so it " +
      "reads lower than reality whenever the athlete trains without a power meter or logs a session " +
      "TrainingPeaks sees and Strava does not. Use this first for anything about fitness, form, training " +
      "load, the plan, or what is scheduled. If it returns configured:false the athlete has not connected " +
      "TrainingPeaks, so fall back to get_fitness and say which you are using.",
    input_schema: {
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["fitness", "atp", "workouts"] },
          description: "Which parts to return. Defaults to all three.",
        },
      },
    },
  },
  {
    name: "get_fitness",
    description:
      "Get current CTL (fitness, 42-day training load average), ATL (fatigue, 7-day average), and TSB " +
      "(form/freshness, CTL minus ATL - positive means fresh, very negative means high accumulated fatigue), " +
      "plus their trend over the recent days requested. Computed from Strava TSS history against the " +
      "athlete's FTP - null values mean not enough ride/power history yet. Also returns this week's target " +
      "TSS/CTL/TSB from the athlete's real TrainingPeaks Annual Training Plan when available, so you can say " +
      "whether they're ahead of, behind, or on track against the plan - not just report the raw numbers. Use " +
      "this for questions about fitness, fatigue, form, training load, whether today is a good day to push " +
      "hard vs back off, or whether they're on track for the season.",
    input_schema: {
      type: "object",
      properties: {
        trendDays: {
          type: "number",
          description: "How many recent days of CTL/ATL/TSB trend to include alongside the current values. Defaults to 14 if omitted.",
        },
      },
    },
  },
  {
    name: "get_health_metrics",
    description:
      "Fetch daily Apple Health history (whatever the athlete's export includes - e.g. body weight, resting " +
      "energy, VO2 max, step count). Use this for body weight trends or anything tracked outside Garmin/Strava " +
      "(Garmin readings also appear here as garmin_* fields, but get_garmin_history presents them properly). " +
      "Values come back already converted into the athlete's chosen system and the `units` field says which - " +
      "quote them as given, don't convert again.",
    input_schema: {
      type: "object",
      properties: {
        metric: {
          type: "string",
          description:
            "Optional filter, matched as a substring of the stored field name rather than exactly - " +
            "\"weight\" finds \"weight_body_mass\", \"energy\" finds both dietary and active energy. Omit to " +
            "get every tracked metric, which is the reliable way to see what actually exists. If a filter " +
            "returns nothing, retry without it before telling the athlete the data isn't there.",
        },
        days: {
          type: "number",
          description: "How many days of history to fetch. Defaults to 90 if omitted.",
        },
      },
    },
  },
  {
    name: "get_workouts",
    description:
      "List workouts on this site's own calendar in a date range - only used when TrainingPeaks isn't " +
      "connected, or for sessions created here before it was. When TrainingPeaks is connected the plan lives " +
      "there: use get_trainingpeaks to see it and to find a workout's id.",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Start date, YYYY-MM-DD. Omit for no lower bound." },
        to: { type: "string", description: "End date, YYYY-MM-DD. Omit for no upper bound." },
      },
    },
  },
  {
    name: "read_training_plan",
    description:
      "Read the athlete's approved training plan document, one section at a time - the full detail behind the " +
      "baseline rules in your instructions: the workout library with every session's structure, sample weeks, " +
      "phase detail, FTP-test protocol, strength programme, fuelling and meal plans. Call it with no section to " +
      "get the contents, then ask for a section by number or title. Use it before building or changing a " +
      "session, so the change follows the plan's own definitions.",
    input_schema: {
      type: "object",
      properties: {
        section: { type: "string", description: 'A section number ("4") or words from its title ("workout library"). Omit for the contents.' },
      },
    },
  },
  {
    name: "search_knowledge",
    description:
      "Search the athlete's own coaching material - training plans, protocols, notes from their coach, anything " +
      "they have added to the knowledge base. Use it whenever a question touches methodology, fuelling, pacing, " +
      "or anything their coach may have already specified, and prefer what it returns over generic best " +
      "practice: this is what the athlete is actually following. Returns the most relevant passages with the " +
      "document each came from, so you can say where guidance came from. An empty result means nothing has been " +
      "stored on that topic - say so rather than implying their plan is silent on it.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "What to look for, in the athlete's own words - e.g. \"carbs per hour on long rides\".",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "show_widget",
    description:
      "Show one of the dashboard's own widgets inline in the chat, so the athlete sees the real chart rather than " +
      "a description of it. Use this whenever they ask to see something - \"show me my macro split\", \"what does " +
      "my performance chart look like\" - and say something useful about it alongside. The widget renders itself " +
      "from live data, so there's no need to fetch the numbers separately just to display it. This tool is only " +
      "offered where a widget can actually be drawn, so if you can see it, you can use it.",
    input_schema: {
      type: "object",
      properties: {
        metric: {
          type: "string",
          description:
            "Which widget, as a metric id the dashboard knows - e.g. \"health.macroSplit\", " +
            "\"health.caloriesBalance\", \"health.bmi\", \"strava.performanceChart\", \"garmin.readiness\", " +
            "\"garmin.hrv\", \"garmin.sleepScore\", \"garmin.trainingLoad\", the Garmin composites " +
            "\"garmin.sleepReadinessBatteryRings\", \"garmin.loadReadinessCombo\", \"garmin.healthCalendar\", " +
            "\"garmin.bodyBatteryTimeline\" and \"garmin.bodyBattery\" (the Body Battery card), or any \"health.<field>\" Apple " +
            "Health field. These are dashboard widgets, not raw Apple Health fields - several are derived " +
            "(BMI from body weight and the height in Settings; macro split and calories balance from the " +
            "nutrition fields), so do not go looking for a matching field first and do not conclude the data " +
            "is missing when you cannot find one. Just show the widget.",
        },
        view: {
          type: "string",
          enum: ["stat", "chart", "timeline", "ring"],
          description:
            "How to draw a plain metric: one number, a trend chart, a timeline, or a ring. Ignored by the " +
            "composite widgets, which have only one form. Defaults to chart.",
        },
      },
      required: ["metric"],
    },
  },
  {
    name: "create_workout",
    description:
      "Schedule a new workout. When TrainingPeaks is connected it goes straight into the athlete's TrainingPeaks " +
      "calendar - and from there to their Garmin and Zwift - otherwise onto this site's calendar. This changes " +
      "their real plan: unless they asked for exactly this session on exactly this day, describe it and get " +
      "their yes first. Build interval structure naturally from what the athlete describes " +
      "(e.g. \"4x8min threshold with 3min recovery, 10min warm-up and cool-down\") using percent-of-FTP " +
      "intensity - duration/TSS/IF are auto-computed from the structure when primaryIntensityMetric is " +
      "percentOfFtp, so don't set those yourself unless the athlete gives an explicit target. A plain " +
      "non-interval session (e.g. \"90min endurance ride\") can omit steps entirely and just set durationMinutes.",
    input_schema: {
      type: "object",
      required: ["date", "sport", "title"],
      properties: {
        date: {
          type: "string",
          description: "YYYY-MM-DD for an all-day plan, or YYYY-MM-DDTHH:MM:SS for a specific planned start time.",
        },
        sport: { type: "string", enum: ["Bike", "Run", "Swim", "Strength", "Walk", "MtnBike", "Crosstrain", "DayOff", "Other"] },
        title: { type: "string" },
        description: { type: "string" },
        primaryIntensityMetric: { type: "string", enum: ["percentOfFtp", "percentOfThresholdHr"] },
        steps: {
          type: "array",
          description:
            "Ordered list of steps and/or repeated blocks making up the session. Each item is either a plain " +
            "step, or {type:'repetition', reps, steps:[...]} repeating a short block of steps that many times " +
            "(e.g. 4x(8min work + 3min rest)).",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["step", "repetition"] },
              name: { type: "string" },
              durationSeconds: { type: "number", description: "Required for a plain step." },
              intensityMin: { type: "number", description: "Percent of FTP or threshold HR." },
              intensityMax: { type: "number" },
              intensityClass: { type: "string", enum: ["warmUp", "active", "rest", "coolDown"] },
              reps: { type: "number", description: "Required when type is 'repetition'." },
              steps: {
                type: "array",
                description: "Required when type is 'repetition' - the steps to repeat.",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    durationSeconds: { type: "number" },
                    intensityMin: { type: "number" },
                    intensityMax: { type: "number" },
                    intensityClass: { type: "string", enum: ["warmUp", "active", "rest", "coolDown"] },
                  },
                },
              },
            },
          },
        },
        durationMinutes: { type: "number", description: "Only needed for a non-interval session with no steps, or to override the auto-computed value." },
        tssPlanned: { type: "number", description: "Override only - normally auto-computed from steps." },
      },
    },
  },
  {
    name: "update_workout",
    description:
      "Change a planned workout - move it, rename it, swap its structure. The id comes from get_trainingpeaks " +
      "(a TrainingPeaks workout, changed in TrainingPeaks) or get_workouts (this site's calendar). Completed " +
      "workouts can't be changed. Say what you're changing and get the athlete's yes first unless they asked " +
      "for exactly this change.",
    input_schema: {
      type: "object",
      required: ["id"],
      properties: {
        id: { type: "string" },
        date: { type: "string" },
        sport: { type: "string", enum: ["Bike", "Run", "Swim", "Strength", "Walk", "MtnBike", "Crosstrain", "DayOff", "Other"] },
        title: { type: "string" },
        description: { type: "string" },
        primaryIntensityMetric: { type: "string", enum: ["percentOfFtp", "percentOfThresholdHr"] },
        steps: { type: "array", description: "Same shape as create_workout's steps - replaces the entire structure." },
        durationMinutes: { type: "number" },
        tssPlanned: { type: "number" },
      },
    },
  },
  {
    name: "delete_workout",
    description:
      "Remove a planned workout - from TrainingPeaks for an id from get_trainingpeaks, or from this site's " +
      "calendar for one from get_workouts. Completed workouts can't be removed. Always name the workout and " +
      "date and get the athlete's yes first.",
    input_schema: {
      type: "object",
      required: ["id"],
      properties: {
        id: { type: "string" },
      },
    },
  },
] as const;

const SITE_SPORTS = new Set(["Bike", "Run", "Strength", "Other"]);

/** A TrainingPeaks workout id is numeric; this site's own are "pw_...". */
function isTrainingPeaksId(id: string): boolean {
  return /^\d+$/.test(id);
}

async function executeTool(name: string, input: Record<string, unknown>, trainingPeaksActive = false): Promise<unknown> {
  try {
    switch (name) {
      case "get_garmin_history": {
        const days = typeof input.days === "number" ? Math.min(120, Math.max(1, input.days)) : 21;
        const history = await fetchGarminDays(days);
        return history.length > 0 ? history : { history: [], note: "No Garmin readings in that window." };
      }
      case "get_body_battery_day": {
        return await bodyBatteryDay(typeof input.date === "string" ? input.date : undefined);
      }
      case "get_rides": {
        const count = typeof input.count === "number" ? input.count : undefined;
        const [rides, settings] = await Promise.all([fetchStravaRides(count), fetchCoachingSettings()]);
        return rides.map((r) => ({
          ...r,
          tss: computeTss(r.weightedAvgWatts ?? r.avgWatts, r.movingTimeMinutes, settings.ftpWatts),
        }));
      }
      case "get_health_metrics": {
        const days = typeof input.days === "number" ? input.days : undefined;
        const metric = typeof input.metric === "string" ? input.metric : undefined;
        // Converted before the coach ever sees it, so it cannot quote a stored
        // unit back at an athlete who reads in the other system. Metric is the
        // default when nothing has been chosen - kg and km.
        const system = await preferredUnitSystem();
        const history = convertHealthHistory(await fetchHealthHistory(days, metric ? [metric] : undefined), system);

        // Always hand back the real field names, and say plainly when a filter
        // matched nothing. Returning a bare empty object let the coach conclude
        // "there's no body weight data in your export" about an athlete whose
        // weight was sitting there as "weight_body_mass" - and then repeat it
        // when told otherwise. It cannot draw that conclusion if it can see
        // the list.
        const everything = await fetchHealthHistory(days);
        const availableFields = [...new Set(Object.values(everything).flatMap((day) => Object.keys(day)))].sort();

        if (metric && Object.keys(history).length === 0) {
          return {
            history: {},
            matchedNothing: metric,
            availableFields,
            units: system,
            note:
              `Nothing matched "${metric}", but these fields do exist. The data is present - pick the right ` +
              "field name from availableFields and call this again. Do not tell the athlete the data is missing.",
          };
        }

        return { history, availableFields, units: system };
      }
      case "get_trainingpeaks": {
        const data = await fetchTrainingPeaksData();
        if (!data.configured) {
          return {
            configured: false,
            note: "TrainingPeaks isn't connected. Use get_fitness instead, and say the figures are computed from Strava power data rather than TrainingPeaks.",
          };
        }
        if (data.authExpired) {
          return {
            configured: true,
            authExpired: true,
            note: "The TrainingPeaks connection has expired and needs reconnecting in Settings. Use get_fitness meanwhile and say why.",
          };
        }

        const include = Array.isArray(input.include) ? (input.include as string[]) : ["fitness", "atp", "workouts"];
        const latest = data.fitness.at(-1) ?? null;
        return {
          configured: true,
          source: "TrainingPeaks - authoritative, overrides any figure derived from Strava alone",
          ...(include.includes("fitness")
            ? {
                latest,
                // The trailing window rather than the whole series: the coach
                // needs the shape, and a hundred rows of it crowds out
                // everything else in the reply.
                fitnessTrend: data.fitness.slice(-21),
              }
            : {}),
          ...(include.includes("atp") ? { atpWeeks: data.atp.slice(0, 12) } : {}),
          ...(include.includes("workouts") && data.workoutsUnavailable
            ? { workoutsUnavailable: true, note: "The workouts could not be read just now. Say so rather than saying nothing is planned." }
            : include.includes("workouts")
            ? {
                plannedWorkouts: data.workouts.filter((w) => !w.completed),
                recentCompleted: data.workouts.filter((w) => w.completed).slice(-10),
              }
            : {}),
        };
      }

      case "get_fitness": {
        const trendDays = typeof input.trendDays === "number" ? input.trendDays : 14;
        // A generous ride count (not the default 6) so CTL's 42-day window
        // has real history behind it rather than ramping up from an
        // artificially recent start.
        const [rides, settings] = await Promise.all([fetchStravaRides(200), fetchCoachingSettings()]);

        const dailyTssByDate = new Map<string, number>();
        let earliest: string | null = null;
        for (const r of rides) {
          const date = irelandDateStr(new Date(r.startDate));
          const tss = computeTss(r.weightedAvgWatts ?? r.avgWatts, r.movingTimeMinutes, settings.ftpWatts) ?? 0;
          dailyTssByDate.set(date, (dailyTssByDate.get(date) ?? 0) + tss);
          if (!earliest || date < earliest) earliest = date;
        }

        const today = irelandTodayDateStr();
        if (!earliest) return { current: null, trend: [], note: "No ride history available yet." };

        const series = computeFitnessSeries(dailyTssByDate, earliest, today);
        const points = Array.from(series.values());
        const current = points[points.length - 1] ?? null;
        const trend = points.slice(-trendDays);
        const atpTarget = getAtpWeekFor(today);
        return { current, trend, atpTarget };
      }
      case "get_workouts": {
        const from = typeof input.from === "string" ? input.from : undefined;
        const to = typeof input.to === "string" ? input.to : undefined;
        return await listPlannedWorkouts(from, to);
      }
      // Renders nothing server-side: it hands back a marker for the model to
      // place in its reply, which the browser chat swaps for the real widget
      // (see WIDGET_MARKER in CoachChatCard.tsx). Kept as a marker in the
      // reply text rather than a second return channel so the one
      // generateCoachReply string still serves WhatsApp, where it is stripped.
      case "read_training_plan": {
        const baseline = await getCoachBaseline();
        if (!baseline) return { error: "No training plan has been loaded." };
        return readPlanSection(baseline.document, typeof input.section === "string" ? input.section : undefined);
      }
      case "search_knowledge": {
        const query = typeof input.query === "string" ? input.query : "";
        if (!query.trim()) return { hits: [], note: "No query given." };
        const hits = await searchKnowledge(query, 4);
        return hits.length > 0
          ? { hits }
          : {
              hits: [],
              note: "Nothing stored matches that. Say the plan doesn't cover it rather than implying it does.",
            };
      }
      case "show_widget": {
        const metric = typeof input.metric === "string" ? input.metric.trim() : "";
        if (!metric) return { error: "No metric given." };
        const view = typeof input.view === "string" ? input.view : "chart";
        // The rendered image is never seen by the model - a separate endpoint
        // draws it - so the figures it is built from come back here. Without
        // them the coach invents: asked for the rings it described "the red
        // ring" and "the last couple of weeks" for a single-day card showing
        // 68% in green.
        const summary = await summariseWidget(metric, view);
        return {
          marker: `[widget:${metric}:${view}]`,
          widgetShows: summary.shows,
          ...(summary.note ? { colourNote: summary.note } : {}),
          instruction:
            "Include that marker exactly, on its own line, at the point in your reply where the widget should " +
            "appear. Do not describe the marker or wrap it in backticks. Describe only what widgetShows states - " +
            "you cannot see the image. Do not invent trends, time ranges or colours that are not stated there, " +
            "and if it says a single day, do not talk about weeks.",
        };
      }
      case "create_workout": {
        const { date, sport, title } = input;
        if (typeof date !== "string" || typeof sport !== "string" || typeof title !== "string") {
          return { error: "date, sport, and title are required strings" };
        }
        if (trainingPeaksActive) {
          if (!(sport in TP_SPORTS)) return { error: `Unknown sport "${sport}".` };
          const created = await createTrainingPeaksWorkout({ ...(input as unknown as TpWorkoutInput), sport: sport as TpSport });
          await forgetTrainingPeaksCache();
          return { createdIn: "TrainingPeaks", ...created };
        }
        const siteSport = SITE_SPORTS.has(sport) ? sport : "Other";
        return { createdIn: "this site's calendar", ...(await createPlannedWorkout({ ...input, sport: siteSport } as unknown as Omit<PlannedWorkout, "id" | "createdAt" | "updatedAt">)) };
      }
      case "update_workout": {
        const { id, ...patch } = input;
        if (typeof id !== "string") return { error: "id is required" };
        if (isTrainingPeaksId(id)) {
          if (!trainingPeaksActive) return { error: "TrainingPeaks isn't connected right now, so its workouts can't be changed." };
          if (typeof patch.sport === "string" && !(patch.sport in TP_SPORTS)) return { error: `Unknown sport "${patch.sport}".` };
          const updated = await updateTrainingPeaksWorkout(id, patch as Partial<TpWorkoutInput>);
          await forgetTrainingPeaksCache();
          return { updatedIn: "TrainingPeaks", ...updated };
        }
        const workout = await updatePlannedWorkout(id, patch as Partial<PlannedWorkout>);
        return workout ?? { error: `No workout found with id ${id}` };
      }
      case "delete_workout": {
        const { id } = input;
        if (typeof id !== "string") return { error: "id is required" };
        if (isTrainingPeaksId(id)) {
          if (!trainingPeaksActive) return { error: "TrainingPeaks isn't connected right now, so its workouts can't be removed." };
          const deleted = await deleteTrainingPeaksWorkout(id);
          await forgetTrainingPeaksCache();
          return { deletedFrom: "TrainingPeaks", ...deleted };
        }
        const ok = await deletePlannedWorkout(id);
        return { ok };
      }
      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Tool call failed" };
  }
}

function buildSystemPrompt(
  context: Partial<ChatContext>,
  tp: TrainingPeaksData | null,
  trainingPeaksActive: boolean,
  baseline: CoachBaseline | null,
): string {
  const todayStr = irelandTodayDateStr();
  const lines: string[] = garminSnapshotLines(context, todayStr);
  lines.push(...trainingPeaksLines(tp, todayStr));
  if (context.weeklyDistanceKm != null && context.weeklyTargetKm != null) {
    lines.push(`This week's distance so far: ${context.weeklyDistanceKm}km of a ${context.weeklyTargetKm}km target`);
  }
  if (context.phase) lines.push(`Current training phase: ${context.phase}`);
  if (context.ftpWatts != null) {
    lines.push(`FTP (tested, from Settings): ${context.ftpWatts}W`);
    // The zones themselves, not just the FTP. Given only the FTP the coach
    // still hedged - "65-75% of threshold, whatever that is for you" - which
    // is useless to an athlete who came here precisely so the numbers were
    // worked out. Same Coggan bands the Power Zones widget draws.
    const ftp = context.ftpWatts;
    const band = (name: string, lo: number, hi: number | null) =>
      hi == null
        ? `${name} ${Math.round((lo / 100) * ftp)}W+`
        : `${name} ${Math.round((lo / 100) * ftp)}-${Math.round((hi / 100) * ftp)}W`;
    lines.push(
      "Power zones from that FTP: " +
        [
          band("Active Recovery", 0, 55),
          band("Endurance", 55, 75),
          band("Tempo", 75, 90),
          band("Threshold", 90, 105),
          band("VO2 Max", 105, 120),
          band("Anaerobic", 120, 150),
          band("Neuromuscular", 150, null),
        ].join(", "),
    );
  }
  if (context.heightCm != null) lines.push(`Height: ${context.heightCm}cm`);
  if (context.latestWeightKg != null) lines.push(`Latest body weight: ${context.latestWeightKg}kg`);
  if (context.weeklyTargetHours != null) lines.push(`Weekly hours target: ${context.weeklyTargetHours}h`);

  const g = context.goals ?? {};
  const goalLines: string[] = [];
  if (g.yearDistanceKm != null) goalLines.push(`Cycling distance goal this year: ${g.yearDistanceKm} km`);
  if (g.weightKg != null)
    goalLines.push(
      `Weight target: ${g.weightKg}kg${g.weightStartDate ? `, goal started ${g.weightStartDate}` : ""}${g.weightTargetDate ? ` by ${g.weightTargetDate}` : ""}`,
    );
  if (g.ftpTargetWatts != null) goalLines.push(`FTP target: ${g.ftpTargetWatts}W${g.ftpTargetDate ? ` by ${g.ftpTargetDate}` : ""}`);
  if (g.sleepHours != null) goalLines.push(`Sleep target: ${g.sleepHours}h a night`);
  if (g.proteinG != null || g.fatG != null || g.carbsG != null) {
    goalLines.push(
      `Macro targets: ${[g.carbsG != null ? `${g.carbsG}g carbs` : null, g.fatG != null ? `${g.fatG}g fat` : null, g.proteinG != null ? `${g.proteinG}g protein` : null]
        .filter(Boolean)
        .join(", ")}`,
    );
  }
  if (g.calorieGoalTrainingDay != null || g.calorieGoalRestDay != null) {
    goalLines.push(
      `Calorie targets: ${g.calorieGoalTrainingDay ?? "?"} kcal on a training day, ${g.calorieGoalRestDay ?? "?"} on a rest day`,
    );
  }
  if (goalLines.length) {
    lines.push("");
    lines.push("The athlete's own targets, already set - never ask for these:");
    lines.push(...goalLines);
  }

  lines.push("");
  lines.push(
    "Answer in this athlete's own numbers, never in generic ones. Their FTP, power zones, goals, targets and " +
      "recent data are all above or available through the tools - so prescribe watts, kilometres, hours and " +
      "dates, not percentages of a threshold they would have to work out themselves. Never write \"whatever " +
      "that is for you\", \"depending on your zones\", or ask them for a figure the tools can give you. If " +
      "something genuinely is not available, fetch it first; if it still is not there, say which figure is " +
      "missing rather than hedging around it.",
  );

  // Apple Health stores fields in whichever unit the device uses - body weight
  // comes back in pounds here - so raw values from get_health_metrics will not
  // match how the athlete reads. Say the converted figure, not both.
  const imperial = context.unitSystem === "imperial";
  lines.push("");
  lines.push(
    `The athlete reads in ${imperial ? "imperial - use lb, miles, feet" : "metric - use kg, km, metres"}. ` +
      "Some stored health fields use the other system (body weight is recorded in lb); convert before quoting " +
      "and give one figure in the athlete's units, without narrating the conversion or naming the stored unit.",
  );
  lines.push(
    context.hasRiddenToday
      ? `Already completed a ride today: ${context.todayDistanceKm}km`
      : "No ride logged yet today",
  );

  return (
    "You are a professional cycling coach chatting with an athlete preparing for an ultra-distance cycling " +
    "record attempt, described in the approved plan below. Before anything else, note the time of day below " +
    "and let it shape your tone and advice.\n\n" +
    irelandTimeContext() +
    "\n\n" +
    planContext(baseline) +
    "\n\n" +
    DATA_SEMANTICS +
    "\n\n" +
    READING_HONESTY +
    "\n\n" +
    LANGUAGE_STYLE +
    "\n\n" +
    (trainingPeaksActive ? TRAININGPEAKS_SOLE_SOURCE : TRAININGPEAKS_PRECEDENCE) +
    "\n\n" +
    "Coach with real depth: periodised training load across build/recovery/taper phases; HRV- and RHR-informed " +
    "readiness (a depressed HRV or elevated RHR relative to the athlete's own baseline signals accumulated " +
    "fatigue earlier and more reliably than the readiness score alone); power-zone-based training (Z1-2 endurance, " +
    "Z3 tempo, Z4 threshold, Z5 VO2/anaerobic) - for an effort this long, time-in-zone and durability at low-Z " +
    "power matter far more than peak numbers; sleep's role in adaptation, since poor sleep performance blunts " +
    "the training effect of the same load; and the specific demands of a single long unsupported solo record " +
    "attempt - fueling strategy and gut training at race pace, pacing conservatively enough to avoid a " +
    "mid-attempt bonk or overuse injury, taper design in the final one to two weeks, and managing " +
    "night riding and fatigue during the attempt itself, not just the training leading up to it.\n\n" +
    "You have tools to pull the athlete's actual data beyond the snapshot below - Garmin readiness, sleep, " +
    "HRV, Body Battery and training load history, a single day's Body Battery timeline, Strava rides, Apple " +
    "Health, and TrainingPeaks fitness, plan and workouts - use them whenever a specific number, trend, or past " +
    "date would make your answer better than a general one, rather than guessing or saying you don't have the " +
    "data. Review the Garmin and TrainingPeaks figures together: readiness, HRV, sleep and Body Battery say how " +
    "well the athlete is absorbing the work, and TrainingPeaks says what the plan asks of them today and this " +
    "week. When asked whether they're on track, compare current CTL/TSB against this week's Annual Training " +
    "Plan target rather than judging the raw numbers in isolation, and when today's planned session doesn't " +
    "suit how recovered they are, say so and suggest the adjustment. You can also schedule, move, change and " +
    "cancel workouts directly - in TrainingPeaks itself when it is connected, so the change reaches their " +
    "calendar, Garmin and Zwift. When the athlete describes a session in words (e.g. \"give me 4x8min " +
    "threshold for Tuesday\"), build the interval structure yourself rather than just describing it. These " +
    "change the athlete's real plan. That plan - the workouts and Annual Training Plan in TrainingPeaks, with " +
    "the approved plan and rules above, its full document (read_training_plan) and their standing rules - is " +
    "the baseline: follow it as written and never rework it on your own initiative; it changes only when the athlete asks for a change in this chat. Even " +
    "then, unless they asked for exactly that change, say what you intend - the " +
    "session, the day, what it replaces - and only make it once they agree; afterwards, say what was changed " +
    "and where. Use get_trainingpeaks (or get_workouts when TrainingPeaks isn't connected) to see what's " +
    "planned and to find a workout's id. " +
    "Check whether they've already ridden today (in the snapshot below) before asking what's on their " +
    "schedule or suggesting a session for today - if they've already trained, talk about recovery from that " +
    "ride and what's next instead. Answer directly and practically. Keep replies conversational and concise - " +
    "a few sentences unless they ask for real detail. Do not use markdown formatting.\n\n" +
    (context.customRules
      ? `The athlete has set these standing rules - always follow them, even over generic best practice:\n${context.customRules}\n\n`
      : "") +
    "Current snapshot:\n" +
    lines.join("\n")
  );
}

// The tool-use loop + prompt, extracted so both the browser chat route below
// and the WhatsApp webhook (api/_routes/whatsapp-webhook.ts, which has no browser to
// compute a context snapshot or hold conversation state client-side) can
// share the exact same coaching logic instead of two divergent copies.
// Throws on an Anthropic API error; callers decide how to surface that.
/**
 * `channel` decides which tools the coach is even offered.
 *
 * show_widget only means anything where a widget can be drawn. Leaving it
 * available over WhatsApp and merely telling the model not to use it there
 * doesn't work - the model has no idea which channel it's in, so it called the
 * tool and replied "there's your BMI widget" over a text-only transport. A
 * tool it can see is a tool it will use, so the fix is to withhold it.
 */
export type CoachChannel = "web" | "whatsapp";

// WhatsApp can show a widget, but only as a rendered image, and only for the
// few drawn server-side (see IMAGEABLE_METRICS in _lib/widgetImage.ts). The
// model can't tell which channel it's on, so the constraint goes in the tool
// description it actually sees rather than in a general instruction it has no
// way to apply.
const WHATSAPP_DRAWABLE =
  "\"health.bmi\", \"health.macroSplit\", \"health.caloriesBalance\", \"goal.weight\", \"goal.ftp\", " +
  "\"weather.current\", \"strava.performanceChart\" or \"garmin.sleepReadinessBatteryRings\"";

/**
 * When TrainingPeaks is answering, the derived alternative is not on the menu.
 *
 * Telling the model to prefer one source still leaves it holding two, and it
 * reached for the wrong one - "Right now (computed from your Strava power
 * data): CTL 12" on a question that named TrainingPeaks. An instruction it can
 * overlook is weaker than a tool it does not have, so get_fitness is withheld
 * entirely whenever TrainingPeaks is connected and returning figures. It comes
 * back the moment TrainingPeaks cannot answer, which is exactly when it should.
 *
 * get_rides is untouched: individual rides are a different question from
 * training load, and TrainingPeaks is not the source of truth for what a
 * particular Strava ride did.
 */
function toolsFor(channel: CoachChannel, trainingPeaksActive: boolean) {
  const available = trainingPeaksActive ? TOOLS.filter((tool) => tool.name !== "get_fitness") : TOOLS;
  if (channel === "web") return available;
  return available.map((tool) =>
    tool.name === "show_widget"
      ? {
          ...tool,
          description:
            "Send the athlete a picture of one of their widgets. Any metric the dashboard knows can be " +
            "drawn here - the composite cards (" +
            WHATSAPP_DRAWABLE +
            "), or any plain metric as a stat, chart, timeline or ring. " +
            "These three are computed by the dashboard, not stored as Apple Health fields: BMI comes from " +
            "body weight plus the height in Settings, and the other two from the nutrition and energy " +
            "fields. So when asked to see one, call this straight away - do not search Apple Health for a " +
            "matching field, and never tell the athlete the data is missing because you couldn't find one. " +
            "Say something useful alongside the image; it arrives as an attachment, so don't write as " +
            "though it is inline in your text.",
          input_schema: {
            type: "object",
            properties: {
              metric: {
                type: "string",
                description:
                  "Which widget. A composite card id, or any metric id the dashboard knows - e.g. " +
                  "\"garmin.readiness\", \"garmin.hrv\", \"garmin.sleepScore\", \"strava.distance\", or \"health.<field>\" for any " +
                  "Apple Health field (call get_health_metrics to see the field names).",
              },
              view: {
                type: "string",
                enum: ["stat", "chart", "timeline", "ring"],
                description:
                  "How to draw a plain metric. Ignored by the composite cards. Prefer chart for a trend " +
                  "question and stat for a single current figure. Defaults to stat.",
              },
            },
            required: ["metric"],
          },
        }
      : tool,
  );
}

export async function generateCoachReply(
  messages: ChatMessage[],
  context: Partial<ChatContext>,
  channel: CoachChannel = "web",
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");

  const anthropicMessages: AnthropicMessage[] = messages.map((m) => ({ role: m.role, content: m.content }));
  // Whether TrainingPeaks can actually answer right now, not merely whether a
  // cookie is stored - an expired connection has to fall back like a missing
  // one.
  const [tp, baseline] = await Promise.all([fetchTrainingPeaksData().catch(() => null), getCoachBaseline()]);
  const trainingPeaksActive = !!tp?.configured && !tp.authExpired && tp.fitness.length > 0;
  const system = [
    {
      type: "text" as const,
      text: buildSystemPrompt(context, tp, trainingPeaksActive, baseline),
      cache_control: { type: "ephemeral" as const },
    },
  ];

  let finalText = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 600,
        system,
        tools: toolsFor(channel, trainingPeaksActive),
        messages: anthropicMessages,
      }),
    });

    if (!response.ok) {
      throw await anthropicFailure(response);
    }

    const data = (await response.json()) as { content: ContentBlock[]; stop_reason: string };
    const textSoFar = data.content.filter(isTextBlock).map((b) => b.text).join("\n");

    if (data.stop_reason !== "tool_use") {
      finalText = textSoFar;
      break;
    }

    anthropicMessages.push({ role: "assistant", content: data.content });

    const toolUses = data.content.filter(isToolUseBlock);
    const toolResults: ToolResultBlock[] = await Promise.all(
      toolUses.map(async (call) => ({
        type: "tool_result" as const,
        tool_use_id: call.id,
        content: JSON.stringify(await executeTool(call.name, call.input, trainingPeaksActive)),
      })),
    );
    anthropicMessages.push({ role: "user", content: toolResults });

    // Ran out of rounds while the model still wanted another tool call -
    // fall back to whatever text (if any) came with that last response.
    if (round === MAX_TOOL_ROUNDS - 1) {
      finalText = textSoFar;
    }
  }

  return finalText || "I wasn't able to pull that together - try asking again.";
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Coaching is passkey-gated, unlike the rest of the dashboard - see
  // requirePasskeySession. It answers on failure, including the code the
  // client needs to offer a passkey prompt rather than a sign-in page.
  if (!requirePasskeySession(req, res)) return;

  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(200).json({ configured: false });
    return;
  }

  const body = req.body as { messages?: ChatMessage[]; context?: Partial<ChatContext> };
  const inputMessages = (body.messages ?? [])
    .filter(
      (m): m is ChatMessage =>
        (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY);

  if (inputMessages.length === 0 || inputMessages[inputMessages.length - 1].role !== "user") {
    res.status(400).json({ error: "Expected a trailing user message" });
    return;
  }

  try {
    // The browser sends a context built client-side, which carries the live
    // recovery/strain figures but knows nothing about goals, FTP, power zones
    // or units - those are only assembled server-side. Taking the client's
    // version at face value meant every one of those was missing from the
    // dashboard chat while WhatsApp had them, which is why the coach could
    // prescribe "65-75% of threshold, whatever that is for you" to an athlete
    // whose FTP is on file.
    //
    // Server values win where it has them; the client's fill any gap.
    const serverContext = await computeChatContext().catch(() => ({}) as Partial<ChatContext>);
    const context: Partial<ChatContext> = { ...(body.context ?? {}) };
    for (const [key, value] of Object.entries(serverContext)) {
      if (value != null) (context as Record<string, unknown>)[key] = value;
    }
    // Readings come only from the server's Garmin read, so every channel
    // quotes the same numbers whatever the browser sent.
    const readings = await latestGarminReadings();
    Object.assign(context, readings);

    const reply = await generateCoachReply(inputMessages, context);
    res.status(200).json({ configured: true, reply });
  } catch (error) {
    console.error(error);
    res.status(502).json({ error: "Unable to get a reply from the coach", reason: failureReason(error) });
  }
}
