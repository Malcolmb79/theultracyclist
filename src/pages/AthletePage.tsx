import { useEffect, useRef, useState } from "react";
import { useAuthSession } from "../utils/useAuthSession";
import { useDashboardTheme } from "../utils/useDashboardTheme";
import SignInGate from "../components/shared/SignInGate";
import TabNav from "../components/shared/TabNav";
import ProfileMenu from "../components/shared/ProfileMenu";
import styles from "./AthletePage.module.css";

type Loaded = { uploadedAt: string | null };

/**
 * The athlete dashboard file (see api/_routes/athlete-dashboard.ts), framed
 * from its own address. That response carries a sandboxing security policy, so
 * its scripts run in an opaque origin and can't read this site's cookies or
 * call its API. (An srcdoc frame would inherit this page's policy instead,
 * which blocks the file's inline scripts and leaves it blank.)
 */
export default function AthletePage() {
  useDashboardTheme();
  const auth = useAuthSession();
  const [file, setFile] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (auth.status !== "signed-in") return;
    fetch("/api/athlete-dashboard")
      .then(async (r) => {
        if (r.ok) return (await r.json()) as Loaded;
        const body = (await r.json().catch(() => ({}))) as { code?: string };
        throw new Error(body.code === "passkey-required" ? "This page needs a passkey sign-in." : `Couldn't load (${r.status})`);
      })
      .then(setFile)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load the dashboard."));
  }, [auth.status]);

  if (auth.status === "loading") return <div className={styles.page}><p className={styles.message}>Loading…</p></div>;
  if (auth.status === "signed-out") return <SignInGate title="Athlete" />;

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setError(null);
    setBusy(true);
    try {
      const html = await picked.text();
      const r = await fetch("/api/athlete-dashboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ html }) });
      const body = (await r.json().catch(() => ({}))) as { error?: string; uploadedAt?: string };
      if (!r.ok) throw new Error(body.error ?? `Couldn't upload (${r.status})`);
      setFile({ uploadedAt: body.uploadedAt ?? new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload the file.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    if (!window.confirm("Remove the dashboard file from the site?")) return;
    const r = await fetch("/api/athlete-dashboard", { method: "DELETE" });
    if (r.ok) setFile({ uploadedAt: null });
    else setError(`Couldn't remove it (${r.status})`);
  };

  const updated = file?.uploadedAt ? new Date(file.uploadedAt).toLocaleString("en-IE", { dateStyle: "medium", timeStyle: "short" }) : null;

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <TabNav
          items={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Trends", href: "/dashboard/trends" },
            { label: "Coaching", href: "/dashboard/coaching" },
            { label: "Meals", href: "/dashboard/meals" },
            { label: "Athlete", href: "/dashboard/athlete", active: true },
            { label: "Race", href: "/dashboard/race" },
          ]}
          trailing={<ProfileMenu />}
        />
      </div>

      <div className={styles.bar}>
        <span className={styles.muted}>
          {error ? <span className={styles.error}>{error}</span> : updated ? `Uploaded ${updated} · private, passkey only` : "Private, passkey only"}
        </span>
        <div className={styles.actions}>
          <input ref={input} className={styles.hiddenInput} type="file" accept=".html,text/html" onChange={(e) => void upload(e.target.files?.[0])} />
          <button type="button" className={styles.button} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : file?.uploadedAt ? "Replace file" : "Upload dashboard file"}
          </button>
          {file?.uploadedAt && (
            <button type="button" className={styles.button} onClick={() => void remove()}>
              Remove
            </button>
          )}
        </div>
      </div>

      {!file ? (
        !error && <p className={styles.message}>Loading your dashboard…</p>
      ) : file.uploadedAt ? (
        <iframe key={file.uploadedAt} className={styles.frame} title="Athlete dashboard" src={`/api/athlete-dashboard?view=1&v=${encodeURIComponent(file.uploadedAt)}`} />
      ) : (
        <p className={styles.message}>No dashboard yet. Upload the HTML file to show it here.</p>
      )}
    </div>
  );
}
