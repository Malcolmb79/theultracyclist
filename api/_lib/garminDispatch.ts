import { getJSON, setJSON } from "./kvStore.js";

/**
 * Starts the Garmin sync (.github/workflows/garmin-sync.yml) on GitHub
 * Actions now, rather than waiting for its schedule - which GitHub runs late
 * and drops, so it can go eight hours between runs and miss the night's sleep.
 *
 * Called when the signed-in dashboard is opened (api/_routes/auth-session.ts),
 * by the early-morning Vercel cron, and every 15 minutes by an outside timer
 * (cron-job.org calling /api/cron-refresh?garmin=1 with the CRON_SECRET) -
 * Vercel's free plan runs its own crons only once a day. At most once every
 * MIN_GAP_MS between them all,
 * so the readings are fresh whenever they're looked at. Needs
 * GITHUB_DISPATCH_TOKEN in Vercel: a fine-grained GitHub token for this
 * repository only, with Actions read and write. Without it, does nothing.
 */
const KEY = "garmin:dispatched-at";
/** Short enough for a 15-minute outside timer (cron-job.org) to start a run on every tick. */
const MIN_GAP_MS = 10 * 60 * 1000;
const WORKFLOW = "garmin-sync.yml";

export type KickResult = "started" | "recent" | "not-configured" | "failed";

export async function kickGarminSync(): Promise<KickResult> {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return "not-configured";
  const last = (await getJSON<number>(KEY)) ?? 0;
  if (Date.now() - last < MIN_GAP_MS) return "recent";
  // Claimed before asking, so two pages opening together start one run, not two.
  await setJSON(KEY, Date.now());
  const owner = process.env.VERCEL_GIT_REPO_OWNER || "Malcolmb79";
  const repo = process.env.VERCEL_GIT_REPO_SLUG || "theultracyclist";
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "theultracyclist",
      },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 204) return "started";
    console.error("kickGarminSync: GitHub answered", res.status, (await res.text()).slice(0, 200));
  } catch (error) {
    console.error("kickGarminSync failed", error);
  }
  // Let the next page open try again rather than waiting out the gap.
  await setJSON(KEY, last);
  return "failed";
}
