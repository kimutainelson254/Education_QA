"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDateTimeDMY } from "@/lib/qa/date-format";
import {
  Check,
  CheckCircle2,
  Copy,
  Laptop,
  MailCheck,
  MailPlus,
  RefreshCw,
  Search,
  Send,
  ShieldBan,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Users,
  X,
} from "lucide-react";

const DEPARTMENT_SECTIONS = ["English", "Arabic", "Somali"] as const;
const SECONDARY_KEYWORDS = ["secondary"];

function isSecondaryCampusName(name: string): boolean {
  const low = name.toLowerCase();
  return SECONDARY_KEYWORDS.some((kw) => low.includes(kw));
}

interface ActiveDevice {
  id: string;
  userAgent: string | null;
  ipHint: string | null;
  lastSeenAt: string;
}

interface UserRecord {
  id: string;
  email: string;
  name: string;
  role:
    | "HOD"
    | "QUASO"
    | "Data Analyst"
    | "Education Manager"
    | "Headteacher"
    | "Principal"
    | "Principal / Headteacher";
  section: string | null;
  sectionHead: boolean;
  campusScope: string | null;
  dailyTarget: number;
  status: "Active" | "Suspended" | "Revoked";
  revokedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  isProtectedOwner?: boolean;
  activeSessions: ActiveDevice[];
}

interface InvitationRecord {
  id: string;
  email: string;
  name: string;
  role: string;
  section: string | null;
  sectionHead: boolean;
  campusScope: string | null;
  dailyTarget: number;
  invitedBy: string;
  expiresAt: string;
  acceptedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  state: "Pending" | "Accepted" | "Expired" | "Cancelled";
  lastEmailStatus?: string | null;
  lastEmailAt?: string | null;
  lastEmailError?: string | null;
}

function emailDeliveryPillClass(status: string | null | undefined): string {
  switch (status) {
    case "Sent":
      return "bg-[#EEF6E2] text-[#24400A] border-[#CFE5AE]";
    case "DeferredNoMailer":
      return "bg-[#FDF3E1] text-[#8A5300] border-[#F3D9A6]";
    case "Failed":
      return "bg-[#FDECEA] text-[#B42318] border-[#F1B7B1]";
    default:
      return "bg-[#F5F5F9] text-[#55536B] border-[#E2E1EC]";
  }
}

function emailDeliveryLabel(status: string | null | undefined): string {
  switch (status) {
    case "Sent":
      return "Email sent";
    case "DeferredNoMailer":
      return "Not sent (no mailer)";
    case "Failed":
      return "Email failed";
    case "Queued":
      return "Queued";
    default:
      return "Not logged";
  }
}

function formatNairobi(iso: string | null): string {
  if (!iso) return "Never";
  return formatDateTimeDMY(iso, iso);
}

function statusPillClass(status: string): string {
  switch (status) {
    case "Active":
    case "Accepted":
      return "bg-[#EEF6E2] text-[#24400A] border-[#CFE5AE]";
    case "Pending":
      return "bg-[#EEEDF7] text-[#1B1361] border-[#CFCDE0]";
    case "Suspended":
    case "Expired":
      return "bg-[#FDF3E1] text-[#8A5300] border-[#F3D9A6]";
    default:
      return "bg-[#FDECEA] text-[#B42318] border-[#F1B7B1]";
  }
}

export function PeopleManager({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [mailerConfigured, setMailerConfigured] = useState<boolean>(true);
  const [campusOptions, setCampusOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [inviteLink, setInviteLink] = useState("");

  // Invite form state
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<UserRecord["role"]>("QUASO");
  const [section, setSection] = useState("English");
  const [sectionHead, setSectionHead] = useState(false);
  const [campusScope, setCampusScope] = useState("All");
  const [dailyTarget, setDailyTarget] = useState("3");

  // Edit / confirmation modal state
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    user: UserRecord;
    action: "suspend" | "revoke" | "delete";
  } | null>(null);
  const [manageUsersOpen, setManageUsersOpen] = useState(false);
  const [selectedManageUserId, setSelectedManageUserId] = useState("");
  const [devicesOpenFor, setDevicesOpenFor] = useState<string | null>(null);
  const [sentInviteIds, setSentInviteIds] = useState<Record<string, number>>({});
  const [bulkResentFeedback, setBulkResentFeedback] = useState(false);
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteFilter, setInviteFilter] = useState<"all" | "pending" | "expired">("all");

  const markInviteSent = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const now = Date.now();
    setSentInviteIds((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = now;
      return next;
    });
    window.setTimeout(() => {
      setSentInviteIds((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          if (next[id] === now) delete next[id];
        }
        return next;
      });
    }, 300_000);
  }, []);

  const openInvitations = useMemo(
    () => invitations.filter((inv) => inv.state !== "Accepted"),
    [invitations]
  );

  const filteredInvitations = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return openInvitations.filter((inv) => {
      if (inviteFilter === "pending" && inv.state !== "Pending") {
        return false;
      }
      if (inviteFilter === "expired" && inv.state !== "Expired") {
        return false;
      }
      if (!q) return true;
      return (
        inv.name.toLowerCase().includes(q) ||
        inv.email.toLowerCase().includes(q) ||
        inv.role.toLowerCase().includes(q) ||
        (inv.section || "").toLowerCase().includes(q) ||
        (inv.campusScope || "").toLowerCase().includes(q)
      );
    });
  }, [openInvitations, inviteFilter, inviteSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/people");
      const data = (await res.json()) as {
        users?: UserRecord[];
        invitations?: InvitationRecord[];
        mailerConfigured?: boolean;
        sectionOptions?: string[];
        campusOptions?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not load people directory.");
      setUsers(data.users || []);
      setInvitations(data.invitations || []);
      setMailerConfigured(data.mailerConfigured !== false);
      setCampusOptions(data.campusOptions || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load people directory.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy("invite");
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name,
          role,
          section,
          sectionHead,
          campusScope,
          dailyTarget: Number(dailyTarget || 3),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        signInUrl?: string;
        expiresAt?: string;
        emailSent?: boolean;
        emailStatus?: string;
        emailError?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not send invitation.");
      setInviteLink(data.signInUrl || "");
      const targetEmail = email.trim().toLowerCase();
      if (data.emailSent) {
        setNotice(
          `Invitation email sent to ${targetEmail} (expires ${formatNairobi(data.expiresAt || null)}).`
        );
      } else if (data.emailStatus === "DeferredNoMailer") {
        setNotice(
          `Invitation saved for ${targetEmail}, but no email was sent because the school Mailer (MAILER_URL / MAILER_KEY) is not configured yet. Share the sign-in link below directly.`
        );
      } else {
        setNotice(
          `Invitation saved for ${targetEmail}, but email delivery failed (${data.emailError || "mailer error"}). Share the sign-in link below directly.`
        );
      }
      setEmail("");
      setName("");
      setSection(role === "QUASO" ? "English" : "");
      setSectionHead(false);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create invitation.");
    } finally {
      setBusy("");
    }
  }

  async function handleInviteAction(id: string, action: "resend" | "cancel") {
    setBusy(`inv:${id}`);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = (await res.json()) as {
        signInUrl?: string;
        emailSent?: boolean;
        emailStatus?: string;
        emailError?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not update invitation.");
      if (action === "resend" && data.signInUrl) setInviteLink(data.signInUrl);
      if (action === "cancel") {
        setNotice("Invitation cancelled.");
      } else if (data.emailSent) {
        markInviteSent([id]);
        setNotice("Invitation extended for 7 days and email re-sent.");
      } else if (data.emailStatus === "DeferredNoMailer") {
        setNotice(
          "Invitation extended for 7 days, but no email was sent (MAILER_URL / MAILER_KEY not configured yet). Copy and share the sign-in link below."
        );
      } else {
        setNotice(
          `Invitation extended for 7 days, but email delivery failed (${data.emailError || "mailer error"}). Share the sign-in link below directly.`
        );
      }
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invitation update failed.");
    } finally {
      setBusy("");
    }
  }

  async function sendTestEmail() {
    setBusy("test_email");
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_email" }),
      });
      const data = (await res.json()) as {
        emailSent?: boolean;
        emailStatus?: string;
        emailError?: string | null;
        recipientEmail?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not send test email.");
      if (data.emailSent) {
        setNotice(`Test email sent to ${data.recipientEmail}. Check your inbox.`);
      } else {
        setErrorMsg(
          data.emailError || `Test email was not sent (${data.emailStatus || "Deferred"}).`
        );
      }
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Test email failed.");
    } finally {
      setBusy("");
    }
  }

  async function resendAllPending() {
    setBusy("resend_pending");
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend_pending" }),
      });
      const data = (await res.json()) as {
        total?: number;
        sentCount?: number;
        deferredCount?: number;
        failedCount?: number;
        lastError?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not resend pending invitations.");
      if (!data.total) {
        setNotice("There are no open pending invitations to resend.");
      } else if (data.sentCount && !data.failedCount && !data.deferredCount) {
        const actionableIds = invitations
          .filter((inv) => inv.state === "Pending" || inv.state === "Expired")
          .map((inv) => inv.id);
        markInviteSent(actionableIds);
        setBulkResentFeedback(true);
        window.setTimeout(() => setBulkResentFeedback(false), 60_000);
        setNotice(`Extended and re-sent ${data.sentCount} invitation email(s).`);
      } else {
        setErrorMsg(
          `Processed ${data.total} invitation(s): ${data.sentCount || 0} sent, ${data.deferredCount || 0} deferred, ${data.failedCount || 0} failed.${
            data.lastError ? ` Reason: ${data.lastError}` : ""
          }`
        );
      }
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not resend pending invitations.");
    } finally {
      setBusy("");
    }
  }

  async function saveUserEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setBusy(`edit:${editingUser.id}`);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingUser.id,
          action: "update",
          name: editingUser.name,
          role: editingUser.role,
          section: editingUser.section || "",
          sectionHead: editingUser.sectionHead,
          campusScope: editingUser.campusScope || "",
          dailyTarget: editingUser.dailyTarget,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not update member.");
      setEditingUser(null);
      setNotice(`Updated ${editingUser.name}'s role and scope. Changes apply on next page load.`);
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update member.");
    } finally {
      setBusy("");
    }
  }

  async function runStatusAction(
    user: UserRecord,
    action: "suspend" | "reactivate" | "revoke" | "delete"
  ) {
    setBusy(`status:${user.id}`);
    setNotice("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/people/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id, action }),
      });
      const data = (await res.json()) as { droppedSessions?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not update status.");
      setConfirmAction(null);
      setNotice(
        action === "delete"
          ? `${user.name} was removed from Accounts (${data.droppedSessions ?? 0} sessions closed). Past reports, observations, and audit logs remain intact.`
          : action === "reactivate"
            ? `${user.name} reactivated.`
            : `${user.name} ${action === "revoke" ? "revoked" : "suspended"} (${
                data.droppedSessions ?? 0
              } active sessions closed immediately).`
      );
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update status.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEEDF7] text-[#1B1361]">
            <Users className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#1B1361]">
              People &amp; access
            </h2>
            <p className="text-sm text-[#55536B]">
              Invite QA team members by verified Google account, adjust roles and scopes, or revoke access at once.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy === "test_email"}
            onClick={() => void sendTestEmail()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
          >
            <MailCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
            {busy === "test_email" ? "Sending test..." : "Send test email"}
          </button>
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

      {notice ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] px-4 py-3 text-sm font-medium text-[#24400A]">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-4 py-3 text-sm font-medium text-[#B42318]"
        >
          {errorMsg}
        </div>
      ) : null}

      {inviteLink ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CFCDE0] bg-[#EEEDF7] px-4 py-3 text-xs text-[#1B1361]">
          <div>
            <span className="font-semibold">Sign in with Google link: </span>
            <code className="font-mono">{inviteLink}</code>
          </div>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(inviteLink)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1B1361] px-3 py-1.5 font-semibold text-white"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            Copy link
          </button>
        </div>
      ) : null}

      {!mailerConfigured ? (
        <div className="rounded-2xl border border-[#F3D9A6] bg-[#FDF9EE] px-4 py-3 text-xs text-[#8A5300] space-y-1.5">
          <p className="font-bold">Automatic invitation emails are currently paused (MAILER_URL / MAILER_KEY not set)</p>
          <p>
            Invitations are saved in the dashboard immediately so staff can already sign in using the Google link shown after inviting.
            To email invitations and reminders automatically via the school Gmail account, deploy the standalone Apps Script mailer (<code>mailer/Code.js</code>), add the <code>MAILER_URL</code> and <code>MAILER_KEY</code> Worker secrets, and click <strong>Send test email</strong> above.
          </p>
        </div>
      ) : null}

      {/* Invite Form */}
      <form
        onSubmit={sendInvite}
        className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2 text-[#1B1361]">
          <MailPlus className="h-5 w-5" strokeWidth={1.75} />
          <h3 className="font-serif text-base font-bold">Invite a team member</h3>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-semibold text-[#18153A]">
            Google email address *
            <input
              type="email"
              required
              placeholder="name@school.org"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#18153A]">
            Full name *
            <input
              type="text"
              required
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#18153A]">
            Role *
            <select
              value={role}
              onChange={(e) => {
                const next = e.target.value as UserRecord["role"];
                setRole(next);
                const nextIsLeader = next === "Headteacher" || next === "Principal";
                setDailyTarget(
                  next === "HOD" || next === "QUASO"
                    ? "3"
                    : nextIsLeader
                      ? "1"
                      : "0"
                );
                if (next === "QUASO") {
                  if (!section || !(DEPARTMENT_SECTIONS as readonly string[]).includes(section)) {
                    setSection("English");
                  }
                } else {
                  setSection("");
                  setSectionHead(false);
                }
                if (nextIsLeader && campusScope === "All") {
                  setCampusScope("");
                } else if (!nextIsLeader && !campusScope) {
                  setCampusScope("All");
                }
              }}
              className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-normal"
            >
              <option value="QUASO">QUASO</option>
              <option value="HOD">HOD</option>
              <option value="Data Analyst">Data Analyst</option>
              <option value="Education Manager">Education Manager</option>
              <option value="Headteacher">Headteacher</option>
              <option value="Principal">Principal</option>
            </select>
          </label>
          {role === "QUASO" ? (
            <label className="space-y-1 text-xs font-semibold text-[#18153A]">
              Section *
              <select
                required
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-normal"
              >
                <option value="">Select section...</option>
                {DEPARTMENT_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          ) : role === "Headteacher" || role === "Principal" ? (
            <div className="space-y-1 text-xs font-semibold text-[#18153A]">
              <span>School level</span>
              <div className="rounded-xl border border-[#E2E1EC] bg-[#F5F5F9] px-3 py-2 text-sm font-normal text-[#1B1361]">
                {role === "Principal" ? "Secondary school" : "Primary & Kindergarten"}
              </div>
            </div>
          ) : (
            <div className="space-y-1 text-xs font-semibold text-[#18153A]">
              <span>Section scope</span>
              <div className="rounded-xl border border-[#E2E1EC] bg-[#F5F5F9] px-3 py-2 text-sm font-normal text-[#55536B]">
                All sections &amp; campuses
              </div>
            </div>
          )}
          <label className="space-y-1 text-xs font-semibold text-[#18153A]">
            {role === "Headteacher"
              ? "Primary / KG campus *"
              : role === "Principal"
                ? "Secondary school *"
                : "Campus scope"}
            <input
              type="text"
              required={role === "Headteacher" || role === "Principal"}
              list={
                role === "Principal"
                  ? "people-secondary-campus-options"
                  : role === "Headteacher"
                    ? "people-primary-campus-options"
                    : "people-campus-options"
              }
              placeholder={
                role === "Principal"
                  ? "Pick Secondary school"
                  : role === "Headteacher"
                    ? "Pick Primary or KG campus"
                    : "All or campus name"
              }
              value={campusScope}
              onChange={(e) => setCampusScope(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
            />
            <datalist id="people-campus-options">
              <option value="All" />
              {campusOptions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <datalist id="people-primary-campus-options">
              {campusOptions
                .filter((c) => !isSecondaryCampusName(c) || c.toLowerCase().includes("new hargeisa"))
                .map((c) => (
                  <option key={c} value={c} />
                ))}
            </datalist>
            <datalist id="people-secondary-campus-options">
              {campusOptions
                .filter((c) => isSecondaryCampusName(c) || c.toLowerCase().includes("new hargeisa"))
                .map((c) => (
                  <option key={c} value={c} />
                ))}
            </datalist>
          </label>
          <label className="space-y-1 text-xs font-semibold text-[#18153A]">
            Daily target
            <input
              type="number"
              min={0}
              max={20}
              value={dailyTarget}
              onChange={(e) => setDailyTarget(e.target.value)}
              className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal tabular-nums"
            />
          </label>
          {role === "QUASO" ? (
            <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-[#18153A]">
              <input
                type="checkbox"
                checked={sectionHead}
                onChange={(e) => setSectionHead(e.target.checked)}
                className="h-4 w-4 rounded border-[#CFCDE0]"
              />
              Section Head permissions
            </label>
          ) : (
            <div className="hidden lg:block" />
          )}
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy === "invite"}
              className="w-full rounded-xl bg-[#1B1361] px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {busy === "invite" ? "Creating invitation..." : "Create 7-day invitation"}
            </button>
          </div>
        </div>
      </form>

      {/* Inline destructive action confirmation */}
      {confirmAction ? (
        <div
          role="dialog"
          aria-label="Confirm access change"
          className="rounded-2xl border-2 border-[#B42318] bg-[#FDECEA] p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="text-sm text-[#18153A]">
            <p className="font-bold text-[#B42318]">
              {confirmAction.action === "delete"
                ? `Delete ${confirmAction.user.name} from Accounts?`
                : confirmAction.action === "revoke"
                  ? `Revoke access for ${confirmAction.user.name}?`
                  : `Suspend ${confirmAction.user.name}?`}
            </p>
            <p className="text-xs text-[#55536B] mt-1">
              {confirmAction.action === "delete"
                ? `Their account row and active sessions for ${confirmAction.user.email} will be deleted permanently (so they cannot sign in unless re-invited). All past reports, observations, action items, and audit logs remain intact.`
                : confirmAction.action === "revoke"
                  ? `All signed-in sessions for ${confirmAction.user.email} will close immediately and future Google sign-ins will be blocked. Past reports and records remain intact.`
                  : `All signed-in sessions for ${confirmAction.user.email} will close immediately until you reactivate the account.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="rounded-xl border border-[#CFCDE0] bg-white px-4 py-2 text-xs font-semibold text-[#18153A]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy.startsWith("status:")}
              onClick={() => void runStatusAction(confirmAction.user, confirmAction.action)}
              className="rounded-xl bg-[#B42318] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {confirmAction.action === "delete"
                ? "Confirm delete"
                : confirmAction.action === "revoke"
                  ? "Revoke (keep in list)"
                  : "Confirm suspend"}
            </button>
            {confirmAction.action === "revoke" ? (
              <button
                type="button"
                disabled={busy.startsWith("status:")}
                onClick={() => void runStatusAction(confirmAction.user, "delete")}
                className="rounded-xl border border-[#B42318] bg-white px-4 py-2 text-xs font-semibold text-[#B42318] hover:bg-[#FDF2F2] disabled:opacity-50"
              >
                Revoke &amp; delete account
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Inline edit drawer/panel */}
      {editingUser ? (
        <form
          onSubmit={saveUserEdit}
          className="rounded-2xl border-2 border-[#1B1361] bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-base font-bold text-[#1B1361]">
              Edit access · {editingUser.email}
            </h3>
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="text-xs font-semibold text-[#55536B] hover:text-[#18153A]"
            >
              Close
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs font-semibold">
              Name
              <input
                type="text"
                required
                value={editingUser.name}
                onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Role
              <select
                value={editingUser.role}
                disabled={Boolean(editingUser.isProtectedOwner || editingUser.id === currentUserId)}
                onChange={(e) => {
                  const next = e.target.value as UserRecord["role"];
                  setEditingUser({
                    ...editingUser,
                    role: next,
                    section:
                      next === "QUASO"
                        ? (DEPARTMENT_SECTIONS as readonly string[]).includes(editingUser.section || "")
                          ? editingUser.section
                          : "English"
                        : null,
                    sectionHead: next === "QUASO" ? editingUser.sectionHead : false,
                  });
                }}
                className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-normal disabled:bg-[#F5F5F9] disabled:text-[#55536B]"
              >
                <option value="QUASO">QUASO</option>
                <option value="HOD">HOD</option>
                <option value="Data Analyst">Data Analyst</option>
                <option value="Education Manager">Education Manager</option>
                <option value="Headteacher">Headteacher</option>
                <option value="Principal">Principal</option>
                {editingUser.role === "Principal / Headteacher" ? (
                  <option value="Principal / Headteacher">Principal / Headteacher (Legacy)</option>
                ) : null}
              </select>
            </label>
            {editingUser.role === "QUASO" ? (
              <label className="space-y-1 text-xs font-semibold">
                Section
                <select
                  value={editingUser.section || ""}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, section: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-normal"
                >
                  <option value="">Select section...</option>
                  {DEPARTMENT_SECTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  {editingUser.section &&
                  !(DEPARTMENT_SECTIONS as readonly string[]).includes(editingUser.section) ? (
                    <option value={editingUser.section}>{editingUser.section}</option>
                  ) : null}
                </select>
              </label>
            ) : editingUser.role === "Headteacher" || editingUser.role === "Principal" ? (
              <div className="space-y-1 text-xs font-semibold">
                <span>School level</span>
                <div className="rounded-xl border border-[#E2E1EC] bg-[#F5F5F9] px-3 py-2 text-sm font-normal text-[#1B1361]">
                  {editingUser.role === "Principal" ? "Secondary school" : "Primary & Kindergarten"}
                </div>
              </div>
            ) : (
              <div className="space-y-1 text-xs font-semibold">
                <span>Section scope</span>
                <div className="rounded-xl border border-[#E2E1EC] bg-[#F5F5F9] px-3 py-2 text-sm font-normal text-[#55536B]">
                  All sections
                </div>
              </div>
            )}
            <label className="space-y-1 text-xs font-semibold">
              Campus scope
              <input
                type="text"
                list={
                  editingUser.role === "Principal"
                    ? "people-secondary-campus-options"
                    : editingUser.role === "Headteacher"
                      ? "people-primary-campus-options"
                      : "people-campus-options"
                }
                value={editingUser.campusScope || ""}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, campusScope: e.target.value })
                }
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold">
              Daily target
              <input
                type="number"
                min={0}
                max={20}
                value={editingUser.dailyTarget}
                onChange={(e) =>
                  setEditingUser({
                    ...editingUser,
                    dailyTarget: Number(e.target.value || 0),
                  })
                }
                className="w-full rounded-xl border border-[#CFCDE0] px-3 py-2 text-sm font-normal"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {editingUser.role === "QUASO" ? (
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={editingUser.sectionHead}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, sectionHead: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#CFCDE0]"
                />
                Section Head permissions
              </label>
            ) : (
              <span className="text-xs text-[#55536B]">
                This role covers all department sections.
              </span>
            )}
            <button
              type="submit"
              disabled={busy.startsWith("edit:")}
              className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Save changes
            </button>
          </div>
        </form>
      ) : null}

      {/* Team Directory */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-serif text-base font-bold text-[#1B1361]">
            Accounts ({users.length})
          </h3>
          <button
            type="button"
            onClick={() => {
              const manageable = users.filter((x) => {
                const hodCount = users.filter((h) => h.role === "HOD" && h.status === "Active").length;
                const lastHod = x.role === "HOD" && x.status === "Active" && hodCount <= 1;
                return !x.isProtectedOwner && x.id !== currentUserId && !lastHod;
              });
              setSelectedManageUserId((prev) => prev || manageable[0]?.id || "");
              setManageUsersOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFCDE0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
            Manage users
          </button>
        </div>

        {/* Dedicated Manage User Access modal/panel (tucks Suspend / Revoke / Delete away from accidental row clicks) */}
        {manageUsersOpen ? (
          (() => {
            const activeHodCount = users.filter(
              (x) => x.role === "HOD" && x.status === "Active"
            ).length;
            const manageableUsers = users.filter((x) => {
              const isLastHod = x.role === "HOD" && x.status === "Active" && activeHodCount <= 1;
              return !x.isProtectedOwner && x.id !== currentUserId && !isLastHod;
            });
            const picked =
              manageableUsers.find((x) => x.id === selectedManageUserId) ||
              manageableUsers[0] ||
              null;

            return (
              <div
                role="region"
                aria-label="Manage user access"
                className="rounded-2xl border-2 border-[#1B1361] bg-[#FAFBFD] p-5 space-y-4 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-[#1B1361]">
                      Manage user access (Suspend, Revoke, Reactivate, or Delete)
                    </h4>
                    <p className="text-[#55536B]">
                      Destructive access controls are grouped here so accounts cannot be suspended or revoked by mistake while browsing the directory.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManageUsersOpen(false)}
                    className="rounded-lg p-1 text-[#55536B] hover:bg-[#EEEDF7]"
                    aria-label="Close manage users panel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {manageableUsers.length === 0 ? (
                  <p className="text-[#55536B]">
                    No non-protected team member accounts available to manage yet.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 items-end">
                    <label className="space-y-1 font-semibold text-[#18153A]">
                      Select team member
                      <select
                        value={picked?.id || ""}
                        onChange={(e) => setSelectedManageUserId(e.target.value)}
                        className="w-full rounded-xl border border-[#CFCDE0] bg-white px-3 py-2 text-sm font-medium text-[#1B1361]"
                      >
                        {manageableUsers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.role} · {m.status}) — {m.email}
                          </option>
                        ))}
                      </select>
                    </label>

                    {picked ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {picked.status === "Active" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmAction({ user: picked, action: "suspend" });
                                setManageUsersOpen(false);
                              }}
                              className="rounded-xl border border-[#F3D9A6] bg-[#FDF3E1] px-3.5 py-2 font-semibold text-[#8A5300] hover:bg-[#FAECD0]"
                            >
                              Suspend access
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmAction({ user: picked, action: "revoke" });
                                setManageUsersOpen(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-3.5 py-2 font-semibold text-[#B42318] hover:bg-[#FAD6D2]"
                            >
                              <ShieldBan className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Revoke access
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy.startsWith("status:")}
                              onClick={() => {
                                setManageUsersOpen(false);
                                void runStatusAction(picked, "reactivate");
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] px-3.5 py-2 font-semibold text-[#24400A]"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Reactivate
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmAction({ user: picked, action: "delete" });
                                setManageUsersOpen(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#F1B7B1] bg-[#FDECEA] px-3.5 py-2 font-semibold text-[#B42318]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Delete permanently
                            </button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })()
        ) : null}
        <div className="overflow-x-auto rounded-xl border border-[#E2E1EC]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EEEDF7] text-[#1B1361]">
              <tr>
                <th className="p-3 text-left">Person</th>
                <th className="p-3 text-left">Role &amp; section</th>
                <th className="p-3 text-left">Scope / target</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Last sign-in (EAT)</th>
                <th className="p-3 text-left">Devices</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E1EC]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-[#55536B]">
                    Loading directory...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-[#55536B]">
                    No accounts yet.
                  </td>
                </tr>
              ) : (
                (() => {
                  const activeHodCount = users.filter(
                    (x) => x.role === "HOD" && x.status === "Active"
                  ).length;
                  return users.map((u) => {
                    const isLastActiveHod =
                      u.role === "HOD" && u.status === "Active" && activeHodCount <= 1;
                    const lockAccessActions = Boolean(
                      u.isProtectedOwner || u.id === currentUserId || isLastActiveHod
                    );
                    return (
                  <tr key={u.id} className="align-top">
                    <td className="p-3">
                      <p className="font-semibold text-[#18153A]">
                        {u.name}
                        {u.id === currentUserId ? " (You)" : ""}
                      </p>
                      <p className="text-[#55536B]">{u.email}</p>
                    </td>
                    <td className="p-3">
                      <p className="font-semibold">{u.role}</p>
                      <p className="text-[#55536B]">
                        {u.section || "—"}
                        {u.sectionHead ? " · Section Head" : ""}
                      </p>
                    </td>
                    <td className="p-3 tabular-nums">
                      <p>{u.campusScope || "All"}</p>
                      <p className="text-[#55536B]">{u.dailyTarget}/day</p>
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 font-semibold ${statusPillClass(
                          u.status
                        )}`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="p-3 whitespace-nowrap text-[#55536B]">
                      {formatNairobi(u.lastLoginAt)}
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() =>
                          setDevicesOpenFor(devicesOpenFor === u.id ? null : u.id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] px-2.5 py-1 font-semibold text-[#1B1361]"
                      >
                        <Laptop className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {u.activeSessions.length} active
                      </button>
                      {devicesOpenFor === u.id && u.activeSessions.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-[11px] text-[#55536B]">
                          {u.activeSessions.map((d) => (
                            <li key={d.id} className="rounded bg-[#F5F5F9] p-1.5">
                              <span className="font-semibold">{d.ipHint || "Web"}</span> ·{" "}
                              {formatNairobi(d.lastSeenAt)}
                              <div className="truncate max-w-[220px]">{d.userAgent || "Browser"}</div>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingUser(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] px-2.5 py-1 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                        >
                          <UserCog className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Edit
                        </button>
                        {lockAccessActions ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#CFCDE0] bg-[#EEEDF7] px-2.5 py-1 font-semibold text-[#1B1361]">
                            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                            {u.isProtectedOwner ? "Owner · Protected" : "Protected"}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                    );
                  });
                })()
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Invitations History */}
      <section className="rounded-2xl border border-[#E2E1EC] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-[#1B1361]">
              Invitations ({openInvitations.length})
            </h3>
            <p className="text-xs text-[#55536B] mt-0.5">
              Open invitations waiting for sign-in. Once accepted, accounts move up to the Accounts list above.
            </p>
          </div>
          {openInvitations.some((inv) => inv.state === "Pending" || inv.state === "Expired") ? (
            <button
              type="button"
              disabled={busy === "resend_pending" || bulkResentFeedback}
              onClick={() => void resendAllPending()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed ${
                bulkResentFeedback
                  ? "border-[#CFE5AE] bg-[#EEF6E2] text-[#24400A]"
                  : "border-[#CFCDE0] bg-white text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
              }`}
            >
              {bulkResentFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Sent
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {busy === "resend_pending" ? "Sending..." : "Resend pending emails"}
                </>
              )}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[210px] max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#55536B]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={inviteSearch}
              onChange={(e) => setInviteSearch(e.target.value)}
              placeholder="Filter invited staff by name, email or role..."
              aria-label="Filter invitations"
              className="w-full rounded-xl border border-[#CFCDE0] bg-[#FAFBFD] pl-8 pr-3 py-1.5 text-xs text-[#18153A] focus:border-[#1B1361] focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1361]"
            />
          </div>
          <div className="inline-flex rounded-xl border border-[#E2E1EC] bg-[#FAFBFD] p-1 text-xs font-semibold">
            {(
              [
                { id: "all", label: "All open" },
                { id: "pending", label: "Invited" },
                { id: "expired", label: "Expired" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setInviteFilter(opt.id)}
                className={`rounded-lg px-3 py-1 transition-colors ${
                  inviteFilter === opt.id
                    ? "bg-[#1B1361] text-white"
                    : "text-[#55536B] hover:text-[#1B1361]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[460px] overflow-auto overscroll-contain rounded-xl border border-[#E2E1EC]">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-[#EEEDF7] text-[#1B1361] shadow-[0_1px_0_#E2E1EC]">
              <tr>
                <th className="p-3 text-left">Invited person</th>
                <th className="p-3 text-left">Role &amp; section</th>
                <th className="p-3 text-left">Status &amp; expiry</th>
                <th className="p-3 text-left">Email delivery</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E1EC]">
              {filteredInvitations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#55536B]">
                    {openInvitations.length === 0
                      ? "No open invitations right now. Accepted invitations appear in Accounts above."
                      : "No invitations match your current filter."}
                  </td>
                </tr>
              ) : (
                filteredInvitations.map((inv) => {
                  const isBusyRow = busy === `inv:${inv.id}`;
                  const isJustSent = Boolean(sentInviteIds[inv.id]);
                  return (
                    <tr key={inv.id} className="align-top hover:bg-[#FAFBFD]">
                      <td className="p-3 min-w-[170px]">
                        <p className="font-semibold text-[#18153A]">{inv.name}</p>
                        <p className="text-[#55536B] break-all">{inv.email}</p>
                      </td>
                      <td className="p-3">
                        <p className="font-semibold text-[#18153A]">{inv.role}</p>
                        <p className="text-[#55536B]">
                          {[
                            inv.section || null,
                            inv.campusScope && inv.campusScope !== "All" ? inv.campusScope : null,
                            inv.sectionHead ? "Section Head" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "All sections"}
                        </p>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 font-semibold ${statusPillClass(
                            inv.state
                          )}`}
                        >
                          {inv.state === "Pending" ? "Invited" : inv.state}
                        </span>
                        <p className="mt-1 text-[11px] text-[#55536B] tabular-nums">
                          Expires: {formatNairobi(inv.expiresAt)}
                        </p>
                        <p className="text-[11px] text-[#55536B]">By {inv.invitedBy}</p>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 font-semibold ${emailDeliveryPillClass(
                            inv.lastEmailStatus
                          )}`}
                        >
                          {emailDeliveryLabel(inv.lastEmailStatus)}
                        </span>
                        {inv.lastEmailAt ? (
                          <p className="mt-1 text-[11px] text-[#55536B] tabular-nums">
                            {formatNairobi(inv.lastEmailAt)}
                          </p>
                        ) : null}
                        {inv.lastEmailStatus && inv.lastEmailStatus !== "Sent" && inv.lastEmailError ? (
                          <p
                            className="mt-0.5 max-w-[200px] truncate text-[11px] text-[#8A5300]"
                            title={inv.lastEmailError}
                          >
                            {inv.lastEmailError}
                          </p>
                        ) : null}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {inv.state === "Pending" || inv.state === "Expired" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusyRow || isJustSent}
                              title={
                                isJustSent
                                  ? "Email sent just now. Locked briefly to avoid sending duplicate emails."
                                  : "Send a fresh 7-day invitation email"
                              }
                              onClick={() => void handleInviteAction(inv.id, "resend")}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1361] ${
                                isJustSent
                                  ? "border-[#CFE5AE] bg-[#EEF6E2] text-[#24400A] cursor-not-allowed"
                                  : "border-[#CFCDE0] bg-white text-[#1B1361] hover:bg-[#EEEDF7] disabled:opacity-50"
                              }`}
                            >
                              {isBusyRow ? (
                                "Sending..."
                              ) : isJustSent ? (
                                <>
                                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                  Sent
                                </>
                              ) : (
                                "Resend"
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusyRow}
                              onClick={() => void handleInviteAction(inv.id, "cancel")}
                              className="rounded-lg border border-[#F1B7B1] bg-[#FDECEA] px-2.5 py-1.5 font-semibold text-[#B42318] hover:bg-[#FADBD8] disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#55536B]">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
