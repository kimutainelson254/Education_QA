"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatDateDMY } from "@/lib/qa/date-format";
import type { SchoolClosureStatus } from "@/lib/qa/rules";
import { isSchoolLeaderRole } from "@/lib/settings/defaults";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileStack,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  PieChart,
  Plus,
  Search,
  Server,
  Settings,
  ShieldAlert,
  Upload,
  Users,
  X,
} from "lucide-react";
import { clearOfflineDrafts } from "@/lib/offline/draft-queue";
import { PwaController } from "./pwa-controller";

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  role: string;
  realRole?: string;
  previewKey?: string | null;
  previewLabel?: string | null;
  section: string | null;
  sectionHead: boolean;
}

interface SearchResults {
  teachers: Array<{ id: string; name: string; campus: string | null; section: string | null }>;
  observations: Array<{
    id: string;
    teacherName: string | null;
    campus: string | null;
    observedDate: string | null;
    percentage: number | null;
  }>;
  actions: Array<{
    id: string;
    issueTitle: string | null;
    issue: string | null;
    campus: string | null;
    status: string | null;
  }>;
  reports: Array<{
    id: string;
    visitDate: string | null;
    campus: string | null;
    officerName: string | null;
  }>;
}

export function AppShell({
  user,
  perms,
  children,
}: {
  user: AppShellUser;
  perms: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [busySignOut, setBusySignOut] = useState<"" | "one" | "all">("");
  const [busyPreview, setBusyPreview] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [bellItems, setBellItems] = useState<
    Array<{ id: string; title: string; body: string; link: string; readAt: string | null }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [closureStatus, setClosureStatus] = useState<SchoolClosureStatus | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);

  const permSet = new Set(perms);
  const canReports = permSet.has("reports") || user.role === "HOD";
  const canObserve =
    user.role === "HOD" ||
    (user.role !== "Data Analyst" &&
      (permSet.has("lesson.observation") || permSet.has("all.observations")));
  const canMonthly = canReports || permSet.has("tracker");
  const canTeachers = permSet.has("teachers") || user.role === "HOD";
  const canObservers = permSet.has("observers") || user.role === "HOD";
  const canWorkplan = permSet.has("workplan") || user.role === "HOD";
  const canTracker = permSet.has("tracker") || user.role === "HOD";
  const canCompiler = permSet.has("compile") || user.role === "HOD";
  const canAnalyst =
    permSet.has("analyst") ||
    permSet.has("analyst.upload") ||
    permSet.has("tracker") ||
    user.role === "HOD";
  const canEmReport = user.role === "HOD";
  const canVerify = user.role === "HOD" && permSet.has("verify");
  const canLessonForm = user.role === "HOD" || permSet.has("lesson.observation");
  const canActions = canReports || canTracker;

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  async function exitRolePreview() {
    setNotifOpen(false);
    setSearchOpen(false);
    await fetch("/api/auth/role-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "off" }),
    });
    window.location.assign("/settings");
  }

  const isPrincipalOrHeadteacher = isSchoolLeaderRole(user.role);
  const navGroups = [
    {
      heading: "Workspace",
      items: [
        { href: "/", label: "Overview", icon: LayoutDashboard, show: true },
        { href: "/observations", label: "Lesson observations", icon: Eye, show: canObserve },
        { href: "/reports/daily", label: "Daily reports", icon: ClipboardCheck, show: canReports },
        { href: "/reports/weekly", label: "Weekly reports", icon: CalendarCheck, show: canReports },
        { href: "/reports/monthly", label: "Monthly reports", icon: CalendarDays, show: canMonthly },
        { href: "/actions", label: "Action items", icon: CheckSquare, show: canReports || canTracker },
        { href: "/notifications", label: "Notifications", icon: Bell, show: !isPrincipalOrHeadteacher },
      ],
    },
    {
      heading: isPrincipalOrHeadteacher ? "Campus & Teachers" : "People & Planning",
      items: [
        {
          href: "/people/teachers",
          label: isPrincipalOrHeadteacher ? "Review teachers" : "Teachers & Watch List",
          icon: GraduationCap,
          show: canTeachers,
        },
        {
          href: "/people/observers",
          label: isPrincipalOrHeadteacher ? "Campus analytics & Charts" : "Observers & Charts",
          icon: PieChart,
          show: canObservers,
        },
        {
          href: "/api/auth/pd-sso",
          label: "Teacher PD",
          icon: BookOpen,
          show: true,
          external: true,
        },
        { href: "/workplans", label: "Workplans", icon: Briefcase, show: canWorkplan },
      ],
    },
    {
      heading: "Department",
      items: [
        { href: "/department/tracker", label: "Team tracker", icon: Activity, show: canTracker },
        { href: "/department/compiler", label: "Department compiler", icon: FileStack, show: canCompiler },
        { href: "/department/analyst", label: "Data Analyst", icon: Upload, show: canAnalyst },
        { href: "/department/em-report", label: "EM Report", icon: BarChart3, show: canEmReport },
      ],
    },
    {
      heading: "Administration",
      items: [
        { href: "/tools/verify", label: "Verify document", icon: FileCheck2, show: canVerify },
        {
          href: "/people",
          label: "People & access",
          icon: Users,
          show: user.role === "HOD" && permSet.has("people.manage"),
        },
        {
          href: "/settings",
          label: "Settings",
          icon: Settings,
          show: user.role === "HOD" && permSet.has("settings.manage"),
        },
        {
          href: "/audit",
          label: "Audit log",
          icon: FileText,
          show: user.role === "HOD" && permSet.has("audit.view"),
        },
        { href: "/tools/sync", label: "Sheet sync", icon: FileSpreadsheet, show: user.role === "HOD" },
        { href: "/department/status", label: "System status", icon: Server, show: user.role === "HOD" },
        { href: "/design", label: "Design kit", icon: Palette, show: user.role === "HOD" },
      ],
    },
  ];

  // Keyboard shortcut: Cmd+K / Ctrl+K
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    const cacheKey = `quaso_bell_summary_v1_${user.email.toLowerCase()}`;
    const now = Date.now();

    // Hydrate cached bell summary immediately so route changes never stall on a fetch
    try {
      const raw = window.sessionStorage.getItem(cacheKey);
      if (raw) {
        const cached = JSON.parse(raw) as {
          ts: number;
          notifications?: Array<{ id: string; title: string; body: string; link: string; readAt: string | null }>;
          unreadCount?: number;
          closureStatus?: SchoolClosureStatus | null;
        };
        if (cached && Array.isArray(cached.notifications)) {
          const timer = window.setTimeout(() => {
            if (!active) return;
            setBellItems(cached.notifications!.slice(0, 5));
            setUnreadCount(cached.unreadCount ?? 0);
            setClosureStatus(cached.closureStatus || null);
          }, 0);
          if (now - cached.ts < 60_000) {
            return () => {
              active = false;
              window.clearTimeout(timer);
            };
          }
        }
      }
    } catch {
      // ignore sessionStorage failure
    }

    async function loadBell() {
      try {
        const res = await fetch("/api/notifications?summary=1");
        if (!res.ok) return;
        const json = (await res.json()) as {
          notifications?: Array<{
            id: string;
            title: string;
            body: string;
            link: string;
            readAt: string | null;
          }>;
          unreadCount?: number;
          closureStatus?: SchoolClosureStatus;
        };
        if (!active) return;
        const items = (json.notifications || []).slice(0, 5);
        setBellItems(items);
        setUnreadCount(json.unreadCount ?? 0);
        setClosureStatus(json.closureStatus || null);
        try {
          window.sessionStorage.setItem(
            cacheKey,
            JSON.stringify({
              ts: Date.now(),
              notifications: items,
              unreadCount: json.unreadCount ?? 0,
              closureStatus: json.closureStatus || null,
            })
          );
        } catch {
          // ignore
        }
      } catch {
        // ignore transient network glitches
      }
    }
    void loadBell();
    return () => {
      active = false;
    };
  }, [pathname, user.email]);

  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) setResults((await res.json()) as SearchResults);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, searchOpen]);

  // Open native date, time, or month picker immediately when clicking anywhere inside the input box
  useEffect(() => {
    const pickerTypes = new Set(["date", "time", "month", "week", "datetime-local"]);
    function onPickerClick(e: MouseEvent) {
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.disabled || target.readOnly || !pickerTypes.has(target.type)) return;
      try {
        (target as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
      } catch {
        // Ignore if unsupported or already open
      }
    }
    document.addEventListener("click", onPickerClick, true);
    return () => document.removeEventListener("click", onPickerClick, true);
  }, []);

  async function clearClientSessionState() {
    try {
      localStorage.removeItem("quaso_daily_draft_v1");
      localStorage.removeItem("quaso_weekly_draft_v1");
    } catch {
      // ignore
    }
    await clearOfflineDrafts();
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      reg?.active?.postMessage({ type: "CLEAR_USER_CACHES" });
    }
    if (typeof caches !== "undefined") {
      const keys = await caches.keys().catch(() => [] as string[]);
      await Promise.all(
        keys.filter((k) => k.startsWith("quaso-pages")).map((k) => caches.delete(k))
      );
    }
  }

  async function signOutOne() {
    setBusySignOut("one");
    await clearClientSessionState();
    await fetch("/api/auth/signout", { method: "POST" });
    window.location.href = "/";
  }

  async function signOutAll() {
    setBusySignOut("all");
    await clearClientSessionState();
    await fetch("/api/auth/signout-all", { method: "POST" });
    window.location.href = "/";
  }

  const isRealHod = (user.realRole || user.role) === "HOD";

  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#1B1361] text-white">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-5 py-5 border-b border-white/10">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          <img
            src="/icons/elm-crest.png"
            alt="ELM International Schools"
            className="h-9 w-9 shrink-0 rounded-xl bg-white p-1 object-contain"
          />
          <div className="min-w-0">
            <p className="font-serif text-sm font-bold leading-snug text-white">
              ELM International Schools
            </p>
            <p className="text-[11px] leading-tight text-[#CFCBF2]">
              Quality Assurance Department
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-lg p-1.5 text-white/80 hover:bg-white/10"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
      {/* ELM Tri-colour accent bar (Navy, Gold, Leaf Green) */}
      <div aria-hidden="true" className="flex h-1 w-full shrink-0">
        <div className="flex-1 bg-[#1B1361]" />
        <div className="flex-1 bg-[#C9A227]" />
        <div className="flex-1 bg-[#8BBD42]" />
      </div>

      {/* Navigation groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => {
          const visible = group.items.filter((i) => i.show);
          if (visible.length === 0) return null;
          return (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#A9A3DD]">
                {group.heading}
              </p>
              {visible.map((item) => {
                const isExternal = "external" in item && Boolean(item.external);
                const active = !isExternal && pathname === item.href;
                const Icon = item.icon;
                if (isExternal) {
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMobileOpen(false)}
                      className="relative flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#E6E3FA] hover:bg-white/10 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  );
                }
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                      active ? "bg-[#C9A227] text-[#1B1361]" : "text-[#E6E3FA] hover:bg-white/10"
                    }`}
                  >
                    <Icon className="relative z-10 h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Footer account strip */}
      <div className="border-t border-white/10 p-3.5 space-y-2">
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C9A227] text-xs font-bold text-[#1B1361]">
            {initials || "QA"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-[#CFCBF2]">
              {user.previewLabel ? `Preview: ${user.previewLabel}` : user.role}
              {!user.previewLabel && user.sectionHead ? " · Section Head" : ""}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            disabled={busySignOut !== ""}
            onClick={signOutOne}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 disabled:opacity-50"
          >
            <LogOut className="h-3 w-3" strokeWidth={1.75} />
            Sign out
          </button>
          <button
            type="button"
            disabled={busySignOut !== ""}
            onClick={signOutAll}
            title="Sign out from every browser and device"
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/20 px-2 py-1.5 text-[11px] font-semibold text-[#F6E4A7] hover:bg-white/10 disabled:opacity-50"
          >
            <ShieldAlert className="h-3 w-3" strokeWidth={1.75} />
            All devices
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7FB] text-[#18153A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[#1B1361] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop persistent left navy sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarBody}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#110C40]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[85vw] h-full">{sidebarBody}</div>
        </div>
      ) : null}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar inspired by Quantro / Nexora */}
        <header className="no-print sticky top-0 z-30 border-b border-[#E4E6F0] bg-white/95 backdrop-blur">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden shrink-0 rounded-xl border border-[#E4E6F0] p-2 text-[#1B1361] hover:bg-[#EEEDF7]"
              >
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              </button>

              {pathname !== "/" ? (
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label="Go back"
                  title="Go back to previous page"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="hidden sm:inline">Back</span>
                </button>
              ) : null}

              {isPrincipalOrHeadteacher ? null : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="flex min-w-0 flex-1 max-w-sm items-center justify-between gap-2 overflow-hidden rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] px-3.5 py-2 text-xs text-[#55536B] hover:border-[#C7C9DE] transition-colors"
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[#55536B]" strokeWidth={1.75} />
                    <span className="truncate">
                      {canActions ? "Search teachers, observations, actions..." : "Search teachers, observations..."}
                    </span>
                  </span>
                  <kbd className="hidden sm:inline-block shrink-0 rounded border border-[#D4D6E4] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#55536B]">
                    ⌘K
                  </kbd>
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isPrincipalOrHeadteacher ? null : (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Open notifications panel"
                  aria-expanded={notifOpen}
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E4E6F0] bg-[#F6F7FB] text-[#1B1361] hover:bg-[#EEEDF7]"
                >
                  <Bell className="h-4 w-4" strokeWidth={1.75} />
                  {unreadCount > 0 ? (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B42318] px-1 text-[9px] font-bold text-white tabular-nums">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  ) : null}
                </button>
                {notifOpen ? (
                  <div
                    role="region"
                    aria-label="Notifications"
                    className="absolute right-0 top-10 z-40 w-96 max-w-[92vw] rounded-2xl border border-[#E4E6F0] bg-white p-4 shadow-xl text-xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-serif font-bold text-[#1B1361]">
                        Notifications ({unreadCount} unread)
                      </p>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] font-semibold text-[#55536B] hover:text-[#1B1361]"
                      >
                        Close
                      </button>
                    </div>
                    {user.role !== "HOD" &&
                    user.role !== "QUASO" &&
                    user.role !== "Data Analyst" ? null : closureStatus?.isClosed ? (
                      <div className="rounded-xl border border-[#CBD7EB] bg-[#F2F6FC] px-2.5 py-2 text-[11px] text-[#1B1361] space-y-0.5">
                        <p className="font-bold">{closureStatus.title}</p>
                        <p className="text-[#55536B]">
                          {user.role === "Data Analyst"
                            ? "Uploads & workplans paused until classes resume."
                            : "Reporting deadlines & workplans paused until classes resume."}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {closureStatus?.isPartial ? (
                          <div className="rounded-xl border border-[#E9D796] bg-[#FDF8E8]/80 px-2.5 py-1.5 text-[11px] text-[#7A5D0B]">
                            <span className="font-bold text-[#1B1361]">{closureStatus.title}:</span>{" "}
                            {(closureStatus.closedSections || []).join(", ")} off
                          </div>
                        ) : null}
                        <div className="rounded-xl border border-[#E9D796] bg-[#FDF8E8] px-2.5 py-2 text-[11px] text-[#7A5D0B] space-y-0.5">
                          <p className="font-bold text-[#1B1361]">Report Deadlines (EAT · Email 30m prior)</p>
                          <p>
                            {user.role === "Data Analyst"
                              ? "Weekly: Thu 1:30 PM · Monthly: 1st, 2:00 PM"
                              : "Daily: 8:30 PM · Weekly: Thu 1:30 PM · Monthly: 1st, 2:00 PM"}
                          </p>
                        </div>
                      </div>
                    )}
                    {bellItems.length === 0 ? (
                      <p className="text-[#55536B] leading-relaxed">
                        You are all caught up. Scheduled school-day reminders appear here.
                      </p>
                    ) : (
                      <div className="max-h-60 space-y-1.5 overflow-y-auto">
                        {bellItems.map((it) => (
                          <Link
                            key={it.id}
                            href={it.link}
                            onClick={() => setNotifOpen(false)}
                            className={`block rounded-xl border p-2.5 hover:bg-[#F6F7FB] ${
                              !it.readAt ? "border-[#CFCDE0] bg-[#FAF9FD]" : "border-[#E4E6F0]"
                            }`}
                          >
                            <p className="font-bold text-[#1B1361] truncate">{it.title}</p>
                            <p className="text-[11px] text-[#55536B] line-clamp-2 mt-0.5">
                              {it.body}
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 border-t border-[#ECEDF5] pt-2">
                      <Link
                        href="/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="rounded-lg bg-[#1B1361] px-3 py-1.5 font-semibold text-white"
                      >
                        View all &amp; settings
                      </Link>
                      {unreadCount > 0 ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/notifications", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "mark_all_read" }),
                            });
                            setUnreadCount(0);
                            setBellItems((prev) =>
                              prev.map((x) => ({ ...x, readAt: new Date().toISOString() }))
                            );
                          }}
                          className="text-[11px] font-semibold text-[#1B1361] underline"
                        >
                          Mark all read
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
              )}

              {canLessonForm ? (
                <Link
                  href="/observations?tab=rubric"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#C9A227] bg-[#FDF8E7] px-3 py-2 text-xs font-bold text-[#1B1361] hover:bg-[#FAF0CD] transition-colors"
                >
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Observe lesson
                </Link>
              ) : null}

              {canReports ? (
                <Link
                  href="/reports/daily"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  New report
                </Link>
              ) : null}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 pt-6 pb-20 lg:py-8 focus:outline-none"
        >
          {user.previewLabel ? (
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C9A227] bg-[#FDF8E8] px-4 py-2.5 text-xs shadow-sm">
              <div className="flex items-center gap-2 text-[#1B1361]">
                <Eye className="h-4 w-4 shrink-0 text-[#8A5300]" strokeWidth={2} />
                <span>
                  <strong>Read-Only Role Preview:</strong> viewing dashboard as{" "}
                  <strong>{user.previewLabel}</strong>. Saving, editing, and submitting are locked.
                </span>
              </div>
              <button
                type="button"
                disabled={busyPreview}
                onClick={() => {
                  setBusyPreview(true);
                  void exitRolePreview();
                }}
                className="rounded-xl bg-[#1B1361] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                {busyPreview ? "Exiting..." : "Exit preview"}
              </button>
            </div>
          ) : null}
          <PwaController />
          {children}
        </main>

        {/* Mobile bottom quick navigation bar (phones only) */}
        <nav
          aria-label="Mobile quick navigation"
          className="no-print fixed bottom-0 inset-x-0 z-30 flex lg:hidden border-t border-[#E4E6F0] bg-white/95 backdrop-blur px-2 py-1.5 justify-around text-[10px] font-semibold"
        >
          <Link
            href="/"
            className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 ${
              pathname === "/" ? "text-[#1B1361] font-bold" : "text-[#55536B]"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" strokeWidth={1.75} />
            <span>Overview</span>
          </Link>
          {canObserve ? (
            <Link
              href="/observations"
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 ${
                pathname === "/observations" ? "text-[#1B1361] font-bold" : "text-[#55536B]"
              }`}
            >
              <Eye className="h-4 w-4" strokeWidth={1.75} />
              <span>Observe</span>
            </Link>
          ) : canObservers ? (
            <Link
              href="/people/observers"
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 ${
                pathname === "/people/observers" ? "text-[#1B1361] font-bold" : "text-[#55536B]"
              }`}
            >
              <PieChart className="h-4 w-4" strokeWidth={1.75} />
              <span>Charts</span>
            </Link>
          ) : null}
          {canReports ? (
            <Link
              href="/reports/daily"
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 ${
                pathname === "/reports/daily" ? "text-[#1B1361] font-bold" : "text-[#55536B]"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />
              <span>Daily</span>
            </Link>
          ) : null}
          {canReports || canTracker ? (
            <Link
              href="/actions"
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 ${
                pathname === "/actions" ? "text-[#1B1361] font-bold" : "text-[#55536B]"
              }`}
            >
              <CheckSquare className="h-4 w-4" strokeWidth={1.75} />
              <span>Actions</span>
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[#55536B]"
          >
            <Menu className="h-4 w-4" strokeWidth={1.75} />
            <span>Menu</span>
          </button>
        </nav>
      </div>

      {/* Cmd+K / Ctrl+K Global Command Search Modal */}
      {searchOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-[#110C40]/55 p-4 pt-20"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-[#E4E6F0] bg-white shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[#E4E6F0] px-4 py-3">
              <Search className="h-4 w-4 text-[#55536B]" strokeWidth={1.75} />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  if (next.trim().length < 2) setResults(null);
                }}
                placeholder={
                  canActions
                    ? "Type at least 2 characters (teacher, campus, action, observer)..."
                    : "Type at least 2 characters (teacher, campus, observer)..."
                }
                className="w-full text-sm text-[#18153A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-[#55536B] hover:bg-[#F6F7FB]"
              >
                Esc
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-3 space-y-3 text-xs">
              {searching ? (
                <p className="p-3 text-center text-[#55536B]">Searching dashboard...</p>
              ) : !results ? (
                <div className="p-2 space-y-1.5">
                  <p className="px-2 text-[11px] font-bold uppercase text-[#55536B]">
                    Quick jump
                  </p>
                  {canLessonForm ? (
                    <Link
                      href="/observations?tab=rubric"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Observe Lesson
                    </Link>
                  ) : null}
                  {canReports ? (
                    <Link
                      href="/reports/daily"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Daily Report (Visit or Non-Observation)
                    </Link>
                  ) : null}
                  {canActions ? (
                    <Link
                      href="/actions"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Review Open &amp; Overdue Action Items
                    </Link>
                  ) : null}
                  {user.role === "Data Analyst" ? (
                    <Link
                      href="/department/analyst"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Upload Weekly / Monthly Data Analyst Report
                    </Link>
                  ) : null}
                  {canObservers ? (
                    <Link
                      href="/people/observers"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Observers &amp; Charts
                    </Link>
                  ) : null}
                  {canWorkplan ? (
                    <Link
                      href="/workplans"
                      onClick={() => setSearchOpen(false)}
                      className="block rounded-xl px-3 py-2 font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
                    >
                      Workplans
                    </Link>
                  ) : null}
                </div>
              ) : (
                <>
                  {results.observations.length > 0 ? (
                    <div>
                      <p className="px-2 pb-1 text-[10px] font-bold uppercase text-[#55536B]">
                        Observations
                      </p>
                      {results.observations.map((o) => (
                        <Link
                          key={o.id}
                          href={
                            canObserve
                              ? `/observations?q=${encodeURIComponent(o.teacherName || "")}`
                              : "/people/observers"
                          }
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[#F6F7FB]"
                        >
                          <span>
                            <strong>{o.teacherName}</strong> · {o.campus} ({formatDateDMY(o.observedDate)})
                          </span>
                          <span className="font-bold text-[#1B1361] tabular-nums">
                            {o.percentage ?? 0}%
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.actions.length > 0 ? (
                    <div>
                      <p className="px-2 pb-1 text-[10px] font-bold uppercase text-[#55536B]">
                        Action items
                      </p>
                      {results.actions.map((a) => (
                        <Link
                          key={a.id}
                          href={`/actions`}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-[#F6F7FB]"
                        >
                          <span className="truncate max-w-md">
                            <strong>{a.issueTitle || a.campus || "Action"}</strong> —{" "}
                            {a.issue}
                          </span>
                          <span className="rounded-full bg-[#EEEDF7] px-2 py-0.5 text-[10px] font-semibold text-[#1B1361]">
                            {a.status}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.reports.length > 0 ? (
                    <div>
                      <p className="px-2 pb-1 text-[10px] font-bold uppercase text-[#55536B]">
                        Daily reports
                      </p>
                      {results.reports.map((r) => (
                        <Link
                          key={r.id}
                          href="/reports/daily"
                          onClick={() => setSearchOpen(false)}
                          className="block rounded-xl px-3 py-2 hover:bg-[#F6F7FB]"
                        >
                          <strong>{formatDateDMY(r.visitDate)}</strong> · {r.campus} ({r.officerName})
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {results.observations.length === 0 &&
                  results.actions.length === 0 &&
                  results.reports.length === 0 &&
                  results.teachers.length === 0 ? (
                    <p className="p-4 text-center text-[#55536B]">
                      No matching records found for &ldquo;{query}&rdquo;.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
