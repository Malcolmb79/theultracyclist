import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getSession, renewedSessionCookie } from "../_lib/session.js";
import { kickGarminSync } from "../_lib/garminDispatch.js";
import { clearRetiredKeys } from "../_lib/legacyCleanup.js";

/**
 * Reports auth state, and keeps an in-use session alive while doing it.
 *
 * The dashboard calls this on load and then periodically (see useAuthSession),
 * so each check pushes the idle timeout out and a session being actively
 * watched is never interrupted to ask for a passkey again. Stop watching and
 * it lapses on the normal timeout; the absolute cap in session.ts is what
 * stops sliding from meaning "forever".
 *
 * Renewal lives here rather than in every authenticated endpoint on purpose:
 * one place that deliberately extends a session is far easier to reason about
 * than twenty-seven that would each be doing it as a side effect of fetching
 * data.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const session = getSession(req);
  const email = session?.email ?? null;
  // An AI agent's read-only key (api/router.ts): reported as such, and never
  // handed a session cookie - the one it's let in on is made per request.
  const agent = req.headers["x-ultracyclist-agent"] === "1";

  if (email && !agent) {
    const refreshed = renewedSessionCookie(req);
    if (refreshed) res.setHeader("Set-Cookie", refreshed);
    // The owner's own sign-in (never an agent's read-only key) tidies away
    // stored data nothing uses any more.
    await clearRetiredKeys();
  }

  // The dashboard's open: start a Garmin sync if the last was a while ago, so
  // its readings are fresh (api/_lib/garminDispatch.ts). Throttled there.
  const garminSync = email ? await kickGarminSync().catch(() => "failed" as const) : undefined;

  // Never cached: a stored "authenticated: true" would outlive the session it
  // describes, and this is the answer the whole dashboard gates on.
  res.setHeader("Cache-Control", "no-store");
  // amr travels to the client so the coaching page can tell a session that
  // needs a passkey from one that isn't signed in at all - those want very
  // different screens.
  res.status(200).json(
    session ? { authenticated: true, email: session.email, amr: session.amr, garminSync, ...(agent ? { readOnly: true } : {}) } : { authenticated: false },
  );
}
