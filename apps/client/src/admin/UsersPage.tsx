import type { AuthUser, Role } from "@ves/shared";
import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "../auth/authStore";
import { ApiError, api } from "./api";
import { askConfirm } from "./ConfirmDialog";

type Row = AuthUser & { lastLoginAt: string | null };

const ROLE_INFO: Record<Role, { label: string; text: string }> = {
  user: { label: "Player", text: "Plays the event only" },
  coadmin: { label: "Co-admin", text: "Plays, and can edit and publish the map" },
  admin: { label: "Admin", text: "Everything (set in ADMIN_EMAILS)" },
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Never");

/** /admin → Users (admin only): who has an account, and who is a co-admin. */
export function UsersPage() {
  const me = useAuthStore((s) => s.user);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    api<Row[]>("/users")
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the users"));
  }, []);

  const change = async (u: Row, role: Role) => {
    const ok = await askConfirm(
      role === "coadmin"
        ? { title: "Make co-admin?", message: `${u.email} will be able to edit and publish the map.`, confirmLabel: "Make co-admin" }
        : { title: "Remove co-admin?", message: `${u.email} goes back to being a regular player.`, confirmLabel: "Remove", danger: true },
    );
    if (!ok) return;
    setBusy(u.id);
    setError(null);
    try {
      setRows(await api<Row[]>(`/users/${encodeURIComponent(u.id)}/role`, { method: "PUT", json: { role } }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't change the role");
    } finally {
      setBusy(null);
    }
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => !q || r.email.includes(q));
  }, [rows, query]);
  const counts = useMemo(() => {
    const c = { user: 0, coadmin: 0, admin: 0 };
    for (const r of rows ?? []) c[r.role]++;
    return c;
  }, [rows]);

  return (
    <div className="page users-page">
      <h2>Users</h2>
      <ol className="users-help">
        <li>People sign up on the game page with their Gmail and a verification code.</li>
        <li>Everyone starts as a <strong>Player</strong>: they only see the game.</li>
        <li>
          Press <strong>Make co-admin</strong> to let someone edit and publish the map. They open it from the game's menu (⚙️ Admin panel).
        </li>
        <li>
          <strong>Admins</strong> are the emails in <code>ADMIN_EMAILS</code> in the server's <code>.env</code>.
        </li>
      </ol>

      {rows && (
        <div className="users-tools">
          <input type="search" placeholder="Search email…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span className="users-count">
            {rows.length} accounts · {counts.admin} admin · {counts.coadmin} co-admin · {counts.user} players
          </span>
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      {!rows && !error && <p>Loading…</p>}
      {rows && (
        <table className="users-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Joined</th>
              <th>Last login</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.email}
                  {u.id === me?.id && <em className="you"> (you)</em>}
                </td>
                <td>
                  <span className={`role-badge ${u.role}`} title={ROLE_INFO[u.role].text}>
                    {ROLE_INFO[u.role].label}
                  </span>
                </td>
                <td>{fmt(u.createdAt)}</td>
                <td>{fmt(u.lastLoginAt)}</td>
                <td className="users-action">
                  {u.role === "user" && (
                    <button className="btn small" disabled={busy === u.id} onClick={() => change(u, "coadmin")}>
                      Make co-admin
                    </button>
                  )}
                  {u.role === "coadmin" && (
                    <button className="btn small" disabled={busy === u.id} onClick={() => change(u, "user")}>
                      Remove co-admin
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="users-empty">
                  {rows.length ? "No email matches the search." : "Nobody has signed up yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
