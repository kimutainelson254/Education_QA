"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDateDMY, formatDateTimeDMY } from "@/lib/qa/date-format";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { InfoTip, SkeletonCard, StatusBadge, UxErrorBanner } from "./ui/feedback";

interface VerificationRecord {
  verificationNo: string;
  copyType: string | null;
  dateIssued: string | null;
  observationDate: string | null;
  campus: string | null;
  section: string | null;
  teacher: string | null;
  subject: string | null;
  className: string | null;
  lessonTitle: string | null;
  observerName: string | null;
  observerTitle: string | null;
  aggregateScore: string | null;
  percentage: string | null;
  status: string | null;
  notes: string | null;
}

interface VerificationLogEntry {
  id: string;
  timestamp: string | null;
  checkedBy: string | null;
  checkerEmail: string | null;
  inputEntered: string | null;
  normalizedNo: string | null;
  result: string | null;
  status: string | null;
  details: string | null;
}

interface LookupResult {
  outcome: "VALID" | "WARNING" | "NOT_FOUND" | "INVALID_CHECK_DIGIT";
  verificationNo?: string;
  record?: VerificationRecord;
  error?: string;
}

export function VerifyWorkspace() {
  const [rawInput, setRawInput] = useState("");
  const [registryCount, setRegistryCount] = useState(0);
  const [recentLogs, setRecentLogs] = useState<VerificationLogEntry[]>([]);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [newStatus, setNewStatus] = useState<"Valid" | "Voided" | "Superseded">("Valid");
  const [statusNotes, setStatusNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tools/verify");
      const json = (await res.json()) as {
        registryCount?: number;
        recentLogs?: VerificationLogEntry[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load verification registry.");
      setRegistryCount(json.registryCount ?? 0);
      setRecentLogs(json.recentLogs || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load verification history."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");
    if (!rawInput.trim()) {
      setErrorMsg("Enter a 12-digit verification number first.");
      return;
    }

    setChecking(true);
    try {
      const res = await fetch("/api/tools/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput }),
      });
      const json = (await res.json()) as LookupResult & { rateLimited?: boolean };
      if (!res.ok && json.rateLimited) {
        setErrorMsg(json.error || "Too many failed attempts. Please wait 10 minutes.");
        return;
      }
      if (!res.ok && !json.outcome) {
        throw new Error(json.error || "Verification lookup failed.");
      }

      setResult(json);
      if (json.record) {
        const cur = (json.record.status || "Valid") as "Valid" | "Voided" | "Superseded";
        setNewStatus(
          cur === "Voided" || cur === "Superseded" || cur === "Valid" ? cur : "Valid"
        );
        setStatusNotes(json.record.notes || "");
      }
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Verification lookup failed.");
    } finally {
      setChecking(false);
    }
  }

  async function handleUpdateStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!result?.record) return;
    setUpdating(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/tools/verify", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verificationNo: result.record.verificationNo,
          newStatus,
          notes: statusNotes,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not update document status.");
      setNotice(json.message || "Updated document verification status.");
      setResult((prev) =>
        prev?.record
          ? {
              ...prev,
              outcome: newStatus === "Valid" ? "VALID" : "WARNING",
              record: { ...prev.record, status: newStatus, notes: statusNotes },
            }
          : prev
      );
      await loadHistory();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update verification status."
      );
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-literata)] text-2xl font-bold text-[#1B1361]">
            Document Verification
          </h1>
          <p className="text-sm text-[#6B7280] mt-0.5">
            Verify 12-digit Luhn-checked rubric and certificate numbers and manage registry status.
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E4EB] bg-white px-4 py-2 text-xs font-semibold text-[#1B1361]">
          {registryCount.toLocaleString()} registered documents
        </div>
      </div>

      {errorMsg && (
        <UxErrorBanner
          title={errorMsg}
          nextStep="Check the verification digits and try again."
        />
      )}
      {notice && (
        <div className="rounded-xl border border-[#B7E4C7] bg-[#EAF7EF] px-4 py-3 text-sm text-[#1E7E45] flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="rounded-2xl border border-[#E2E4EB] bg-white p-5">
        <form onSubmit={handleVerify} className="space-y-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="verify-input"
              className="text-sm font-semibold text-[#1B1361]"
            >
              12-Digit Verification Number
            </label>
            <InfoTip text="Hyphens and spaces are ignored automatically. Every lookup is logged and rate-limited after 10 failed attempts in 10 minutes." />
          </div>
          <div className="flex flex-wrap gap-3">
            <input
              id="verify-input"
              type="text"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="e.g. 2026-4102-8834"
              className="flex-1 min-w-[240px] rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-4 py-2.5 font-mono text-sm text-[#1B1361] tracking-wider"
            />
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B1361] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#281E7E] disabled:opacity-50 cursor-pointer"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
              {checking ? "Checking..." : "Verify document"}
            </button>
          </div>
        </form>
      </section>

      {result && (
        <section className="rounded-2xl border border-[#E2E4EB] bg-white p-5 space-y-5">
          {result.outcome === "VALID" && (
            <div className="rounded-xl border border-[#B7E4C7] bg-[#EAF7EF] p-4 flex items-start gap-3 text-[#1E7E45]">
              <FileCheck2 className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-sm">
                  Valid Document ({result.verificationNo})
                </p>
                <p className="text-xs mt-0.5">
                  Luhn check digit and registry status both passed.
                </p>
              </div>
            </div>
          )}

          {result.outcome === "WARNING" && (
            <div className="rounded-xl border border-[#F5C97B] bg-[#FEF6E6] p-4 flex items-start gap-3 text-[#9A5B00]">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-sm">
                  Status Warning: {result.record?.status} ({result.verificationNo})
                </p>
                <p className="text-xs mt-0.5">
                  This number exists in the registry, but it is not marked Valid.
                </p>
              </div>
            </div>
          )}

          {result.outcome === "NOT_FOUND" && (
            <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-4 flex items-start gap-3 text-[#B42318]">
              <XCircle className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-sm">
                  Not Found in Registry ({result.verificationNo})
                </p>
                <p className="text-xs mt-0.5">
                  Check the digits carefully. If a genuine paper rubric has no entry, confirm with the observer before accepting it.
                </p>
              </div>
            </div>
          )}

          {result.outcome === "INVALID_CHECK_DIGIT" && (
            <div className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] p-4 flex items-start gap-3 text-[#B42318]">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-sm">Invalid Check Digit</p>
                <p className="text-xs mt-0.5">
                  {result.error || "This number failed the 12-digit Luhn verification check."}
                </p>
              </div>
            </div>
          )}

          {result.record && (
            <>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm border-t border-[#E2E4EB] pt-4">
                <div>
                  <dt className="text-xs text-[#6B7280]">Teacher &amp; Lesson</dt>
                  <dd className="font-semibold text-[#1B1361]">
                    {result.record.teacher || "—"}
                  </dd>
                  <dd className="text-xs text-[#6B7280]">
                    {[result.record.subject, result.record.className, result.record.lessonTitle]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B7280]">Campus &amp; Section</dt>
                  <dd className="font-semibold text-[#1B1361]">
                    {result.record.campus || "—"}
                  </dd>
                  <dd className="text-xs text-[#6B7280]">
                    {result.record.section || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B7280]">Score &amp; Copy Type</dt>
                  <dd className="font-semibold text-[#1B1361] tabular-nums">
                    {result.record.percentage ? `${result.record.percentage}%` : "—"}{" "}
                    {result.record.aggregateScore ? `(${result.record.aggregateScore})` : ""}
                  </dd>
                  <dd className="text-xs text-[#6B7280]">
                    {result.record.copyType || "Official Copy"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B7280]">Observer</dt>
                  <dd className="font-medium text-[#1B1361]">
                    {result.record.observerName || "—"}
                  </dd>
                  <dd className="text-xs text-[#6B7280]">
                    {result.record.observerTitle || ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B7280]">Observation / Issue Date</dt>
                  <dd className="font-medium text-[#1B1361] tabular-nums">
                    {formatDateDMY(result.record.observationDate)}
                  </dd>
                  <dd className="text-xs text-[#6B7280] tabular-nums">
                    Issued: {formatDateDMY(result.record.dateIssued)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B7280]">Registry Status</dt>
                  <dd className="mt-1">
                    <StatusBadge
                      tone={result.record.status === "Valid" ? "green" : "amber"}
                      label={result.record.status || "Valid"}
                    />
                  </dd>
                </div>
              </dl>

              <form
                onSubmit={handleUpdateStatus}
                className="border-t border-[#E2E4EB] pt-4 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Update Status
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) =>
                      setNewStatus(e.target.value as "Valid" | "Voided" | "Superseded")
                    }
                    className="rounded-xl border border-[#E2E4EB] bg-white px-3 py-2 text-sm text-[#1B1361]"
                  >
                    <option value="Valid">Valid</option>
                    <option value="Voided">Voided</option>
                    <option value="Superseded">Superseded</option>
                  </select>
                </div>
                <div className="flex-1 min-w-[220px]">
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Reason / Registry Note
                  </label>
                  <input
                    type="text"
                    value={statusNotes}
                    onChange={(e) => setStatusNotes(e.target.value)}
                    placeholder="Reason for voiding or superseding this copy"
                    className="w-full rounded-xl border border-[#E2E4EB] bg-[#FAFBFD] px-3 py-2 text-sm text-[#1B1361]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={updating}
                  className="rounded-xl border border-[#1B1361] bg-white px-4 py-2 text-sm font-semibold text-[#1B1361] hover:bg-[#F5F6FA] disabled:opacity-50 cursor-pointer"
                >
                  {updating ? "Updating..." : "Save status"}
                </button>
              </form>
            </>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-[#E2E4EB] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E4EB]">
          <h2 className="font-[family-name:var(--font-literata)] text-base font-bold text-[#1B1361]">
            Recent Verification Lookups
          </h2>
        </div>
        {loading ? (
          <div className="p-4">
            <SkeletonCard />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F6FA] text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Normalised No.</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3">Checked By</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E4EB]">
                {recentLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#6B7280]">
                      No verification checks recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-4 py-2.5 text-xs text-[#6B7280] tabular-nums">
                        {log.timestamp ? formatDateTimeDMY(log.timestamp) : "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[#1B1361]">
                        {log.normalizedNo || log.inputEntered || "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          tone={
                            log.result === "VALID"
                              ? "green"
                              : log.result === "WARNING"
                                ? "amber"
                                : "red"
                          }
                          label={log.result || "—"}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#374151]">
                        {log.checkedBy || log.checkerEmail || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#6B7280]">
                        {log.details || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
