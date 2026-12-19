"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatDateTimeDMY } from "@/lib/qa/date-format";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import {
  Activity,
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Mail,
  Play,
  RefreshCw,
  Sliders,
} from "lucide-react";
import { EmptyState, InfoTip, SkeletonCard, StatusBadge, ToastBanner, UxErrorBanner } from "./ui/feedback";
import { SchoolClosedBanner } from "./ui/school-closed-banner";

interface NotifRow {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  priority: number;
  readAt: string | null;
  createdAt: string;
}

interface NotifPrefs {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  digestOnly: boolean;
}

interface DeliveryRow {
  id: string;
  recipientEmail: string;
  channel: string;
  reminderType: string;
  eatDate: string;
  priority: number;
  status: string;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
}

export function NotificationsWorkspace({
  isHod,
  userRole = "QUASO",
}: {
  isHod: boolean;
  userRole?: string;
}) {
  const [tab, setTab] = useState<"inbox" | "prefs" | "status">("inbox");
  const [items, setItems] = useState<NotifRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotifPrefs>({
    inAppEnabled: true,
    emailEnabled: true,
    pushEnabled: false,
    digestOnly: false,
  });
  const [hodStatus, setHodStatus] = useState<{
    eatDate: string;
    emailSentToday: number;
    failedCount: number;
    recentDeliveries: DeliveryRow[];
  } | null>(null);
  const [mailerConfigured, setMailerConfigured] = useState(false);
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);

  const [loading, setLoading] = useState(true);
  const [pushInfo, setPushInfo] = useState<{
    configured: boolean;
    publicKey: string | null;
    subscribedCount: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/notifications");
      const json = (await res.json()) as {
        notifications?: NotifRow[];
        unreadCount?: number;
        preferences?: NotifPrefs;
        closureStatus?: SchoolClosureStatus;
        hodStatus?: typeof hodStatus;
        mailerConfigured?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Could not load notifications.");
      setItems(json.notifications || []);
      setUnreadCount(json.unreadCount ?? 0);
      if (json.preferences) setPrefs(json.preferences);
      setClosureStatus(json.closureStatus || null);
      setHodStatus(json.hodStatus || null);
      setMailerConfigured(Boolean(json.mailerConfigured));
      const pRes = await fetch("/api/notifications/push").catch(() => null);
      if (pRes && pRes.ok) {
        setPushInfo((await pRes.json()) as NonNullable<typeof pushInfo>);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", id }),
    });
    await load();
  }

  async function markAllRead() {
    setBusy(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      const json = (await res.json()) as { message?: string };
      setNotice(json.message || "Marked all read.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function savePrefs(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_preferences", ...prefs }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save preferences.");
      setNotice(json.message || "Preferences saved.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save preferences.");
    } finally {
      setBusy(false);
    }
  }

  async function enablePushOnDevice() {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setErrorMsg("Web Push is not supported in this browser.");
      return;
    }
    if (!pushInfo?.publicKey) {
      setErrorMsg("VAPID Web Push keys are not configured on this server yet.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setErrorMsg("Notification permission was not granted in the browser.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const raw = atob(pushInfo.publicKey.replace(/-/g, "+").replace(/_/g, "/"));
      const keyBytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) keyBytes[i] = raw.charCodeAt(i);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes,
      });
      const json = sub.toJSON();
      const res = await fetch("/api/notifications/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
      });
      const out = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(out.error || "Could not register push subscription.");
      setNotice(out.message || "Push notifications active on this device.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not enable Web Push.");
    } finally {
      setBusy(false);
    }
  }

  async function runEvaluator(forceRun: boolean) {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "evaluate_now", forceRun }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Reminder check failed.");
      setNotice(json.message || "Reminder check completed.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reminder check failed.");
    } finally {
      setBusy(false);
    }
  }

  async function retryFailed() {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry_failed" }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Retry failed.");
      setNotice(json.message || "Retry complete.");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center">
            <h1 className="font-serif text-2xl font-bold text-[#1B1361]">
              Notifications &amp; Reminders
            </h1>
            <InfoTip text="Reminders follow the ELM academic calendar (Saturday–Wednesday school days, East Africa Time) and prevent duplicate alerts for the same item on the same day." />
          </div>
          <p className="text-sm text-[#55536B]">
            {isHod
              ? `${unreadCount} unread alert(s) · Configure your channels or check delivery logs.`
              : `${unreadCount} unread alert(s) · Scheduled alerts and updates appear here.`}
          </p>
        </div>

        {isHod ? (
          <div className="inline-flex rounded-2xl border border-[#E4E6F0] bg-white p-1.5 shadow-sm text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("inbox")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 ${
                tab === "inbox" ? "bg-[#1B1361] text-white" : "text-[#55536B] hover:bg-[#EEEDF7]"
              }`}
            >
              <Bell className="h-3.5 w-3.5" strokeWidth={1.75} />
              Inbox ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setTab("prefs")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 ${
                tab === "prefs" ? "bg-[#1B1361] text-white" : "text-[#55536B] hover:bg-[#EEEDF7]"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" strokeWidth={1.75} />
              My channels
            </button>
            <button
              type="button"
              onClick={() => setTab("status")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 ${
                tab === "status" ? "bg-[#1B1361] text-white" : "text-[#55536B] hover:bg-[#EEEDF7]"
              }`}
            >
              <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
              Delivery status
            </button>
          </div>
        ) : null}
      </div>

      {errorMsg ? <UxErrorBanner title="Notification service error." reason={errorMsg} /> : null}

      {userRole === "Education Manager" ? null : closureStatus?.isClosed ? (
        <SchoolClosedBanner
          status={closureStatus}
          context="notifications"
          isHod={isHod}
        />
      ) : (
        <section className="rounded-2xl border border-[#E9D796] bg-[#FDF8E8] px-4 py-3 text-xs text-[#7A5D0B] flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="font-bold text-[#1B1361]">
              {userRole === "Data Analyst"
                ? "Data Analyst Report Deadlines (East Africa Time)"
                : "QA Report Submission Deadlines (East Africa Time)"}
            </p>
            <p>
              {userRole === "Data Analyst" ? (
                <>
                  <strong>Weekly:</strong> Thursday 1:30 PM ·{" "}
                  <strong>Monthly:</strong> 1st of month at 2:00 PM
                </>
              ) : (
                <>
                  <strong>Daily:</strong> 8:30 PM (school days) ·{" "}
                  <strong>Weekly:</strong> Thursday 1:30 PM ·{" "}
                  <strong>Monthly:</strong> 1st of month at 2:00 PM
                </>
              )}
            </p>
          </div>
          <span className="rounded-full border border-[#E9D796] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B1361]">
            Bell &amp; Email alert 30 min before deadline
          </span>
        </section>
      )}

      {loading ? (
        <SkeletonCard rows={5} />
      ) : tab === "inbox" ? (
        <div className="space-y-4">
          {unreadCount > 0 ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4D6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                Mark all read
              </button>
            </div>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description={
                userRole === "Education Manager"
                  ? "Department alerts and observation highlights appear here."
                  : userRole === "Data Analyst"
                    ? "Scheduled weekly, monthly, and workplan reminders appear here."
                    : "Scheduled daily, weekly, monthly, workplan, and overdue-action reminders appear here."
              }
              actionLabel="Back to Overview"
              actionHref="/"
            />
          ) : (
            <div className="space-y-3">
              {items.map((n) => {
                const unread = !n.readAt;
                return (
                  <div
                    key={n.id}
                    className={`rounded-2xl border p-4 shadow-xs transition-colors flex flex-wrap items-start justify-between gap-3 ${
                      unread ? "border-[#CFCDE0] bg-[#FDFCFE]" : "border-[#E4E6F0] bg-white"
                    }`}
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={n.priority === 1 ? "Urgent" : n.priority === 2 ? "Due" : "Reminder"}
                          tone={n.priority === 1 ? "red" : n.priority === 2 ? "amber" : "navy"}
                        />
                        {unread ? <StatusBadge label="Unread" tone="green" /> : null}
                        <span className="text-[11px] text-[#55536B] tabular-nums">
                          {formatDateTimeDMY(n.createdAt)}
                        </span>
                      </div>
                      <h2 className="font-serif text-base font-bold text-[#1B1361]">{n.title}</h2>
                      <p className="text-xs text-[#55536B] leading-relaxed">{n.body}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {unread ? (
                        <button
                          type="button"
                          onClick={() => void markRead(n.id)}
                          className="rounded-xl border border-[#D4D6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#18153A] hover:bg-[#EEEDF7]"
                        >
                          Mark read
                        </button>
                      ) : null}
                      <Link
                        href={n.link}
                        onClick={() => {
                          if (unread) void markRead(n.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#1B1361] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                      >
                        Open
                        <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === "prefs" && isHod ? (
        <form
          onSubmit={savePrefs}
          className="rounded-2xl border border-[#E4E6F0] bg-white p-6 shadow-sm space-y-4 max-w-xl"
        >
          <h2 className="font-serif text-base font-bold text-[#1B1361]">
            Choose how you receive QA reminders
          </h2>

          {(
            [
              ["inAppEnabled", "In-app notifications (Notification bell)", "Recommended for all staff."],
              ["emailEnabled", "Email reminders (through school mailer)", "Grouped into daily digests where possible."],
              ["pushEnabled", "Web Push notifications (installed PWA)", "Activated automatically once the installable app is enabled."],
              ["digestOnly", "Always group non-urgent reminders into one daily digest email", "Reduces inbox emails and saves daily quota."],
            ] as const
          ).map(([key, label, hint]) => (
            <label
              key={key}
              className="flex items-start gap-3 rounded-xl border border-[#E4E6F0] p-3.5 cursor-pointer hover:bg-[#F6F7FB]"
            >
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-[#1B1361]"
              />
              <span>
                <span className="block text-xs font-bold text-[#1B1361]">{label}</span>
                <span className="block text-[11px] text-[#55536B] mt-0.5">{hint}</span>
              </span>
            </label>
          ))}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            Save channel preferences
          </button>

          {prefs.pushEnabled ? (
            <div className="rounded-xl border border-[#CFCDE0] bg-[#F6F7FB] p-4 space-y-2 text-xs">
              <p className="font-bold text-[#1B1361]">
                Device Web Push Status ({pushInfo?.subscribedCount ?? 0} registered device(s))
              </p>
              <p className="text-[#55536B] leading-relaxed">
                On iPhone and iPad, install ELM QA via <strong>Share → Add to Home Screen</strong> before enabling push notifications.
              </p>
              <button
                type="button"
                disabled={busy || !pushInfo?.configured}
                onClick={() => void enablePushOnDevice()}
                className="rounded-xl border border-[#1B1361] bg-white px-3.5 py-1.5 font-semibold text-[#1B1361] disabled:opacity-50"
              >
                {pushInfo?.configured
                  ? "Enable push on this device"
                  : "VAPID keys pending setup (Phase 9 ready)"}
              </button>
            </div>
          ) : null}
        </form>
      ) : hodStatus ? (
        <div className="space-y-5">
          {!mailerConfigured ? (
            <div className="rounded-2xl border border-[#F3D9A6] bg-[#FDF9EE] p-4 text-xs text-[#8A5300] space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <Mail className="h-4 w-4" strokeWidth={1.75} />
                School Apps Script mailer not yet linked (MAILER_URL / MAILER_KEY)
              </p>
              <p>
                In-app notifications and queue logging work right now; outbound emails are logged as{" "}
                <code>DeferredNoMailer</code> until you configure <code>MAILER_URL</code> and{" "}
                <code>MAILER_KEY</code> secrets.
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B]">Emails sent today (EAT)</p>
              <p className="mt-1 text-2xl font-bold text-[#1B1361] tabular-nums">
                {hodStatus.emailSentToday}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4">
              <p className="text-xs text-[#55536B]">Failed / Deferred deliveries</p>
              <p className="mt-1 text-2xl font-bold text-[#B42318] tabular-nums">
                {hodStatus.failedCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E4E6F0] bg-white p-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runEvaluator(false)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#1B1361] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                Run reminder check
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void retryFailed()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#D4D6E4] bg-white px-3 py-2 text-xs font-semibold text-[#1B1361] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Retry failed
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white shadow-sm">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#EEEDF7] text-[#1B1361]">
                <tr>
                  <th className="p-3 text-left">EAT Date</th>
                  <th className="p-3 text-left">Recipient</th>
                  <th className="p-3 text-left">Type</th>
                  <th className="p-3 text-left">Channel</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-left">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E6F0]">
                {hodStatus.recentDeliveries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[#55536B]">
                      No delivery attempts logged yet.
                    </td>
                  </tr>
                ) : (
                  hodStatus.recentDeliveries.map((d) => (
                    <tr key={d.id} className="hover:bg-[#F6F7FB]">
                      <td className="p-3 tabular-nums whitespace-nowrap">{d.eatDate}</td>
                      <td className="p-3 font-medium text-[#18153A]">{d.recipientEmail}</td>
                      <td className="p-3">{d.reminderType}</td>
                      <td className="p-3">{d.channel}</td>
                      <td className="p-3">
                        <StatusBadge
                          label={d.status}
                          tone={
                            d.status === "Sent" || d.status === "Bundled"
                              ? "green"
                              : d.status === "Failed"
                                ? "red"
                                : d.status === "DeferredNoMailer" || d.status === "SkippedQuota"
                                  ? "amber"
                                  : "navy"
                          }
                        />
                      </td>
                      <td className="p-3 text-[#55536B] max-w-xs truncate">
                        {d.errorMessage || (d.sentAt ? `Sent ${d.sentAt.slice(11, 16)} UTC` : "—")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <ToastBanner message={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
