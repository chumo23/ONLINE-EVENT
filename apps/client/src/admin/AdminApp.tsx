import { useEffect, useState } from "react";
import { can, isStaff, type Permission } from "@ves/shared";
import { AuthScreen } from "../auth/AuthScreen";
import { refreshMe, useAuthStore } from "../auth/authStore";
import "../auth/auth.css";
import { ApiError } from "./api";
import { UsersPage } from "./UsersPage";
import { ConfirmHost, askConfirm } from "./ConfirmDialog";
import { MapEditor } from "./MapEditor";
import { EventSettings, ProximitySettings } from "./SettingsPages";
import { loadDraft, logout, publish, revertDraft, useAdminStore, type AdminTab } from "./adminStore";
import "./admin.css";

/** Logged in, but a player account: no way into the back office. */
function NoAccess() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-logo">🔒</span>
          <h1>No admin access</h1>
          <p className="auth-sub">
            {user?.email} is a player account. Ask an admin to make you a co-admin in Admin → Users.
          </p>
        </div>
        <div className="auth-actions">
          <a className="auth-primary" href="/">
            ▶ Go to Snow Town
          </a>
          <button className="auth-link" onClick={() => logout()}>
            Log in with another account
          </button>
        </div>
      </div>
    </div>
  );
}

function PublishBar() {
  const draft = useAdminStore((s) => s.draft);
  const dirty = useAdminStore((s) => s.dirty);
  const saveState = useAdminStore((s) => s.saveState);
  const version = useAdminStore((s) => s.publishedVersion);
  const errors = useAdminStore((s) => s.errors);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; errors?: string[] } | null>(null);
  if (!draft) return null;

  const doPublish = async () => {
    const ok = await askConfirm({
      title: "Publish the map?",
      message: "Everyone online will switch to the new map right away.",
      confirmLabel: "🚀 Publish",
    });
    if (!ok) return;
    setBusy(true);
    const r = await publish();
    setBusy(false);
    setResult(r.ok ? { ok: true, text: `✓ Published version ${useAdminStore.getState().publishedVersion}` } : { ok: false, text: r.message ?? "Publishing failed", errors: r.errors });
    setTimeout(() => setResult(null), r.ok ? 4000 : 12000);
  };
  const saveText = { idle: "", saving: "Saving draft…", saved: "Draft saved", error: "⚠️ Couldn't save the draft" }[saveState];

  return (
    <div className="publish-bar">
      <span className="status">
        Live: v{version} · {dirty || saveState === "saving" ? "unpublished changes" : "up to date"}
        {saveText && <em> · {saveText}</em>}
      </span>
      <button
        className="btn"
        disabled={busy || !dirty}
        onClick={async () => {
          const ok = await askConfirm({
            title: "Discard changes?",
            message: "All unpublished changes are thrown away and the editor goes back to the live version.",
            confirmLabel: "Discard",
            danger: true,
          });
          if (ok) void revertDraft();
        }}
      >
        Discard changes
      </button>
      <button className="btn primary" disabled={busy || !dirty || errors.length > 0} onClick={doPublish} title={errors.length ? "Fix the map errors before publishing" : ""}>
        {busy ? "Publishing…" : "🚀 Publish"}
      </button>
      {result && (
        <div className={result.ok ? "publish-result ok" : "publish-result bad"}>
          {result.text}
          {result.errors?.slice(0, 5).map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </div>
      )}
    </div>
  );
}

const TABS: { id: AdminTab; label: string; needs: Permission }[] = [
  { id: "map", label: "🗺️ Map editor", needs: "editMap" },
  { id: "event", label: "🎉 Event info", needs: "editSettings" },
  { id: "proximity", label: "🔊 Distances", needs: "editSettings" },
  { id: "users", label: "👥 Users", needs: "manageUsers" },
];

const ROLE_LABEL = { user: "Player", coadmin: "Co-admin", admin: "Admin" } as const;

function Shell() {
  const user = useAuthStore((s) => s.user);
  const tabs = TABS.filter((t) => can(user?.role, t.needs));
  const stored = useAdminStore((s) => s.tab);
  const tab = tabs.some((t) => t.id === stored) ? stored : "map";
  const draft = useAdminStore((s) => s.draft);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadDraft().catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the map"));
  }, []);
  return (
    <div className="admin">
      <header className="admin-header">
        <strong>❄️ Snow Town Admin</strong>
        <nav>
          {tabs.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => useAdminStore.setState({ tab: t.id })}>
              {t.label}
            </button>
          ))}
        </nav>
        {tab === "map" && <PublishBar />}
        <span className="admin-who" title={user?.email}>
          {user?.email} <span className={`role-badge ${user?.role}`}>{user ? ROLE_LABEL[user.role] : ""}</span>
        </span>
        <a href="/" target="_blank" rel="noreferrer" className="btn small" title="Open the game in a new tab and play with this account">
          ▶ Play as player
        </a>
        <button className="btn small" onClick={() => logout()}>Log out</button>
      </header>
      <ConfirmHost />
      <main className="admin-main">
        {tab === "map" && (draft ? <MapEditor /> : <div className="page">{error ?? "Loading the map…"}</div>)}
        {tab === "event" && <EventSettings />}
        {tab === "proximity" && <ProximitySettings />}
        {tab === "users" && <UsersPage />}
      </main>
    </div>
  );
}

export function AdminApp() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    document.title = "Snow Town Admin";
  }, []);
  // Re-read the role from the server (it may have changed since the last visit).
  useEffect(() => {
    setChecked(false);
    if (token) void refreshMe().finally(() => setChecked(true));
  }, [token]);
  if (!token) return <AuthScreen title="Snow Town Admin" allowSignup={false} />;
  if (!checked && !user) return <div className="page">Loading…</div>;
  return isStaff(user?.role) ? <Shell /> : <NoAccess />;
}
