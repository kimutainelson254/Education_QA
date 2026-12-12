"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw } from "lucide-react";

interface AuditEntry {
  id: string;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValueJson: string | null;
  newValueJson: string | null;
  createdAt: string;
}

function formatNairobi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Nairobi",
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AuditViewer() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [entityFilter, setEntityFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (entityFilter) qs.set("entityType", entityFilter);
      if (actionFilter) qs.set("action", actionFilter);
      qs.set("limit", "120");
      const res = await fetch(`/api/audit?${qs.toString()}`);
      const data = (await res.json()) as { entries?: AuditEntry[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load audit log.");
      setEntries(data.entries || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load audit log.");
    } finally {
      setLoading(false);
    }
  }, [actionFilter, entityFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
            <FileText className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#1B1361]">Audit log</h2>
            <p className="text-sm text-[#55536B]">
              Sign-ins, blocked attempts, invitations, role changes, revocations, and settings updates (EAT, UTC+3).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by entity type"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-xs font-medium text-[#18153A]"
          >
            <option value="">All entities</option>
            <option value="auth">Auth</option>
            <option value="session">Sessions</option>
            <option value="invitation">Invitations</option>
            <option value="user">Users</option>
            <option value="setting">Settings</option>
          </select>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-xs font-medium text-[#18153A]"
          >
            <option value="">All actions</option>
            <option value="sign_in">Sign in</option>
            <option value="sign_in_blocked">Blocked sign in</option>
            <option value="sign_out">Sign out</option>
            <option value="sign_out_all">Sign out everywhere</option>
            <option value="invite_created">Invitation created</option>
            <option value="invite_accepted">Invitation accepted</option>
            <option value="invite_resent">Invitation resent</option>
            <option value="invite_cancelled">Invitation cancelled</option>
            <option value="user_updated">User updated</option>
            <option value="user_suspended">User suspended</option>
            <option value="user_reactivated">User reactivated</option>
            <option value="user_revoked">User revoked</option>
            <option value="setting_updated">Setting updated</option>
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-4 py-3 text-sm text-[#B42318]">
          {errorMsg}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-[#E2E1EC] bg-white shadow-sm">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-[#EEEDF7] text-[#1B1361]">
            <tr>
              <th className="p-3 text-left">When (EAT)</th>
              <th className="p-3 text-left">Who</th>
              <th className="p-3 text-left">Action</th>
              <th className="p-3 text-left">Entity</th>
              <th className="p-3 text-left">Previous value</th>
              <th className="p-3 text-left">New value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E1EC]">
            {loading ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[#55536B]">
                  Loading audit records...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[#55536B]">
                  No audit entries match the selected filters yet.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="p-3 whitespace-nowrap tabular-nums text-[#55536B]">
                    {formatNairobi(entry.createdAt)}
                  </td>
                  <td className="p-3 font-medium text-[#18153A]">
                    {entry.actorEmail || "system"}
                  </td>
                  <td className="p-3">
                    <span className="inline-block rounded-full bg-[#EEEDF7] px-2.5 py-0.5 font-semibold text-[#1B1361]">
                      {entry.action}
                    </span>
                  </td>
                  <td className="p-3 text-[#55536B]">
                    <span className="font-semibold text-[#18153A]">{entry.entityType}</span>{" "}
                    <span className="font-mono text-[11px]">{entry.entityId}</span>
                  </td>
                  <td className="p-3 max-w-xs break-all font-mono text-[11px] text-[#55536B]">
                    {entry.oldValueJson || "—"}
                  </td>
                  <td className="p-3 max-w-xs break-all font-mono text-[11px] text-[#18153A]">
                    {entry.newValueJson || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
