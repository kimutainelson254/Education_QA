"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CheckSquare, Download, ShieldAlert } from "lucide-react";
import { countWords } from "@/lib/qa/rules";
import { formatDateDMY } from "@/lib/qa/date-format";
import { EmptyState, SkeletonCard, StatusBadge, ToastBanner, UxErrorBanner } from "./ui/feedback";

interface ActionItemRow {
  id: string;
  createdAt: string | null;
  officerName: string | null;
  category: string | null;
  campus: string | null;
  issueTitle: string | null;
  issue: string | null;
  actionPlan: string | null;
  status: string | null;
  closedOn: string | null;
  ownerName: string | null;
  priority: string | null;
  closureNote: string | null;
  isSafeguarding: boolean | null;
  ageDays: number;
  overdue: boolean;
  escalated: boolean;
}

export function ActionsWorkspace() {
  const [items, setItems] = useState<ActionItemRow[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [canReassign, setCanReassign] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "open" | "overdue" | "closed">("open");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [closingItem, setClosingItem] = useState<ActionItemRow | null>(null);
  const [singleNote, setSingleNote] = useState("");
  const [bulkMode, setBulkMode] = useState<
    "" | "close_selected" | "close_overdue" | "close_open" | "close_all"
  >("");
  const [bulkNote, setBulkNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/actions");
      const json = (await res.json()) as {
        items?: ActionItemRow[];
        owners?: string[];
        canReassign?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load action items.");
      setItems(json.items || []);
      setOwners(json.owners || []);
      setCanReassign(Boolean(json.canReassign));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load action items.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = items.filter((it) => {
    const st = it.status || "Open";
    if (filter === "open") return st !== "Closed";
    if (filter === "overdue") return st !== "Closed" && it.overdue;
    if (filter === "closed") return st === "Closed";
    return true;
  });

  async function submitCloseSingle(e: React.FormEvent) {
    e.preventDefault();
    if (!closingItem) return;
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "close",
          id: closingItem.id,
          closureNote: singleNote,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not close action item.");
      setClosingItem(null);
      setSingleNote("");
      setNotice(json.message || "Action item closed.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not close action item.");
    } finally {
      setBusy(false);
    }
  }

  async function submitBulkClose(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkMode) return;
    setBusy(true);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: bulkMode,
          ids: selectedIds,
          closureNote: bulkNote,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not bulk-close items.");
      setBulkMode("");
      setBulkNote("");
      setSelectedIds([]);
      setNotice(json.message || "Selected action items closed.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not bulk-close items.");
    } finally {
      setBusy(false);
    }
  }

  async function reassignOwner(id: string, ownerName: string) {
    setErrorMsg("");
    setNotice("");
    const res = await fetch("/api/actions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reassign", id, ownerName }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    if (!res.ok) {
      setErrorMsg(json.error || "Could not reassign action.");
      return;
    }
    setNotice(json.message || "Owner updated.");
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
            Action items &amp; follow-ups
          </h1>
          <p className="text-sm text-[#55536B]">
            Items open longer than 14 days are escalated automatically to the Head of QA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm text-xs font-semibold">
            {(
              [
                ["open", "Open"],
                ["overdue", "Overdue (>14d)"],
                ["closed", "Closed"],
                ["all", "All"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-xl px-3 py-1.5 transition-colors ${
                  filter === k
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:bg-[#EEEDF7]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Bulk close action items"
            value={bulkMode}
            onChange={(e) =>
              setBulkMode(
                e.target.value as
                  | ""
                  | "close_selected"
                  | "close_overdue"
                  | "close_open"
                  | "close_all"
              )
            }
            className="rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361]"
          >
            <option value="">Bulk close actions...</option>
            <option value="close_selected" disabled={selectedIds.length === 0}>
              Close selected ({selectedIds.length})
            </option>
            <option value="close_overdue">Close all my overdue items</option>
            <option value="close_open">Close all my open items</option>
            <option value="close_all">Close all eligible items</option>
          </select>

          <a
            href="/api/exports?type=actions"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export CSV
          </a>
        </div>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? (
        <UxErrorBanner
          title="Could not complete the action update."
          reason={errorMsg}
          nextStep="Review your closure note or ownership permissions and try again."
        />
      ) : null}

      {/* Bulk close dialog */}
      {bulkMode ? (
        <form
          onSubmit={submitBulkClose}
          className="rounded-2xl border-2 border-[#1B1361] bg-white p-5 shadow-sm space-y-3"
        >
          <p className="font-serif text-base font-bold text-[#1B1361]">
            Confirm bulk closure ({bulkMode.replace("close_", "").toUpperCase()})
          </p>
          <p className="text-xs text-[#55536B]">
            Add one closure note (at least 10 words) applied to all closed items ({countWords(bulkNote)}{" "}
            / 10 words).
          </p>
          <textarea
            rows={3}
            required
            value={bulkNote}
            onChange={(e) => setBulkNote(e.target.value)}
            placeholder="Explain what follow-up verified resolution across these items..."
            className="w-full rounded-xl border border-[#D4D6E4] p-3 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkMode("")}
              className="rounded-xl border border-[#D4D6E4] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Closing..." : "Confirm bulk close"}
            </button>
          </div>
        </form>
      ) : null}

      {/* Single close dialog */}
      {closingItem ? (
        <form
          onSubmit={submitCloseSingle}
          className="rounded-2xl border-2 border-[#1B1361] bg-white p-5 shadow-sm space-y-3"
        >
          <p className="font-serif text-base font-bold text-[#1B1361]">
            Close: {closingItem.issueTitle || closingItem.category}
          </p>
          <p className="text-xs text-[#55536B]">{closingItem.issue}</p>
          <label className="block space-y-1 text-xs font-semibold">
            Closure note (minimum 10 words · {countWords(singleNote)} / 10 words)
            <textarea
              rows={3}
              required
              value={singleNote}
              onChange={(e) => setSingleNote(e.target.value)}
              placeholder="Describe how the issue was resolved and verified..."
              className="w-full rounded-xl border border-[#D4D6E4] p-3 text-xs font-normal"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setClosingItem(null)}
              className="rounded-xl border border-[#D4D6E4] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Closing..." : "Mark closed"}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <SkeletonCard rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No action items in this view"
          description="Switch filter tabs above or submit a weekly report to record new departmental actions."
          icon={CheckSquare}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left w-8">Sel</th>
                <th className="p-3 text-left">Issue &amp; planned action</th>
                <th className="p-3 text-left">Campus &amp; category</th>
                <th className="p-3 text-left">Owner</th>
                <th className="p-3 text-left">Status / age</th>
                <th className="p-3 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6F0]">
              {filtered.map((it) => {
                const isClosed = (it.status || "Open") === "Closed";
                const checked = selectedIds.includes(it.id);
                return (
                  <tr key={it.id} className="align-top hover:bg-[#F6F7FB]/70">
                    <td className="p-3">
                      {!isClosed ? (
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Select ${it.issueTitle || it.id}`}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              checked ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                            )
                          }
                          className="h-4 w-4 rounded border-[#CFCDE0]"
                        />
                      ) : null}
                    </td>
                    <td className="p-3 max-w-md space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[#18153A]">
                          {it.issueTitle || it.category}
                        </span>
                        {it.isSafeguarding ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FDECEA] px-2 py-0.5 text-[10px] font-bold text-[#B42318]">
                            <ShieldAlert className="h-3 w-3" strokeWidth={1.75} />
                            Safeguarding
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[#55536B]">{it.issue}</p>
                      {it.actionPlan ? (
                        <p className="text-[11px] text-[#1B1361]">
                          <strong>Action:</strong> {it.actionPlan}
                        </p>
                      ) : null}
                      {it.closureNote ? (
                        <p className="text-[11px] text-[#24400A]">
                          <strong>Closure note:</strong> {it.closureNote}
                        </p>
                      ) : null}
                    </td>
                    <td className="p-3">
                      <p className="font-medium text-[#18153A]">{it.campus || "—"}</p>
                      <p className="text-[11px] text-[#55536B]">{it.category}</p>
                    </td>
                    <td className="p-3">
                      {canReassign && owners.length > 0 && !isClosed ? (
                        <select
                          value={it.ownerName || ""}
                          onChange={(e) => void reassignOwner(it.id, e.target.value)}
                          className="rounded-lg border border-[#D4D6E4] bg-white px-2 py-1 text-xs"
                        >
                          <option value={it.ownerName || ""}>{it.ownerName || "Unassigned"}</option>
                          {owners
                            .filter((o) => o !== it.ownerName)
                            .map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span>{it.ownerName || it.officerName || "—"}</span>
                      )}
                    </td>
                    <td className="p-3">
                      {isClosed ? (
                        <StatusBadge
                          label={`Closed ${it.closedOn ? formatDateDMY(it.closedOn) : ""}`}
                          tone="green"
                        />
                      ) : it.overdue ? (
                        <StatusBadge label={`Overdue · ${it.ageDays}d`} tone="red" />
                      ) : (
                        <StatusBadge label={`Open · ${it.ageDays}d`} tone="navy" />
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {!isClosed ? (
                        <button
                          type="button"
                          onClick={() => {
                            setClosingItem(it);
                            setSingleNote("");
                            setErrorMsg("");
                          }}
                          className="rounded-lg border border-[#CFCDE0] bg-white px-3 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          Close
                        </button>
                      ) : (
                        <span className="text-[#55536B]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ToastBanner message={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
