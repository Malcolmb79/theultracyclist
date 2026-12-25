import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requirePasskeySession } from "../_lib/session.js";
import { getJSON, setJSON, deleteKeys } from "../_lib/kvStore.js";

/**
 * The athlete dashboard: a single self-contained HTML file built outside this
 * app (from the athletedata dashboard template) and uploaded here.
 *
 * It's full of health data, and this repository is public, so the file lives
 * only in KV and is served to a passkey session - never committed, never in
 * the client bundle. GET says when it was uploaded, GET ?view=1 is the file
 * for /dashboard/athlete's frame, POST replaces it and DELETE removes it.
 */

const KV_KEY = "athlete-dashboard:file";
// Vercel caps request bodies at 4.5 MB; the built file is about 1 MB.
const MAX_BYTES = 3_500_000;

type Stored = { html: string; uploadedAt: string; bytes: number };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requirePasskeySession(req, res)) return;
  res.setHeader("Cache-Control", "private, no-store");

  if (req.method === "GET") {
    const stored = await getJSON<Stored>(KV_KEY);
    // ?view=1 is the file itself, for the page's frame. It's served under its
    // own Content-Security-Policy (vercel.json): sandboxed, so it runs in an
    // opaque origin with no access to this site's cookies or API, and allowed
    // the inline scripts and styles the site's own policy blocks.
    if (req.query.view) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.status(stored ? 200 : 404).send(stored ? stored.html : "<!doctype html><p>No dashboard uploaded yet.</p>");
      return;
    }
    res.status(200).json(stored ? { uploadedAt: stored.uploadedAt, bytes: stored.bytes } : { uploadedAt: null });
    return;
  }

  if (req.method === "POST") {
    const html = (req.body as { html?: unknown } | undefined)?.html;
    if (typeof html !== "string" || !/^\s*<!doctype html/i.test(html)) {
      res.status(400).json({ error: "Expected the dashboard's HTML file." });
      return;
    }
    const bytes = Buffer.byteLength(html, "utf8");
    if (bytes > MAX_BYTES) {
      res.status(413).json({ error: "That file is too big (over 3.5 MB)." });
      return;
    }
    const stored: Stored = { html, uploadedAt: new Date().toISOString(), bytes };
    if (!(await setJSON(KV_KEY, stored))) {
      res.status(500).json({ error: "Couldn't save the file - try again." });
      return;
    }
    res.status(200).json({ ok: true, uploadedAt: stored.uploadedAt, bytes });
    return;
  }

  if (req.method === "DELETE") {
    await deleteKeys([KV_KEY]);
    res.status(200).json({ ok: true });
    return;
  }

  res.setHeader("Allow", "GET, POST, DELETE");
  res.status(405).json({ error: "Method not allowed" });
}
