"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  role: string;
  section: string | null;
  sectionHead: boolean;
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
  const [busy, setBusy] = useState<"" | "one" | "all">("");
  const permSet = new Set(perms);

  const navItems = [
    { href: "/", label: "Workspace", icon: LayoutDashboard, show: true },
    {
      href: "/people",
      label: "People & access",
      icon: Users,
      show: permSet.has("people.manage"),
    },
    {
      href: "/settings",
      label: "Settings",
      icon: Settings,
      show: permSet.has("settings.manage") || permSet.has("people.manage"),
    },
    {
      href: "/audit",
      label: "Audit log",
      icon: FileText,
      show: permSet.has("audit.view"),
    },
  ].filter((item) => item.show);

  async function signOutOne() {
    setBusy("one");
    await fetch("/api/auth/signout", { method: "POST" });
    window.location.href = "/";
  }

  async function signOutAll() {
    setBusy("all");
    await fetch("/api/auth/signout-all", { method: "POST" });
    window.location.href = "/";
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F9]">
      <header className="bg-[#1B1361] text-white border-b-4 border-[#C9A227]">
        <div className="mx-auto max-w-6xl px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="https://apps.elmischools.com/assets/elm-logo.png"
              alt="ELM International Schools"
              className="h-9 w-auto rounded bg-white p-1"
            />
            <div>
              <h1 className="font-serif text-lg font-bold tracking-tight">
                ELM QA Dashboard
              </h1>
              <p className="text-xs text-[#CFCBF2]">
                {user.name} · {user.role}
                {user.sectionHead ? " · Section Head" : ""}
                {user.section ? ` (${user.section})` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#C9A227]">
              Staging · Phase 3
            </span>
            <button
              type="button"
              disabled={busy !== ""}
              onClick={signOutOne}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              {busy === "one" ? "Signing out..." : "Sign out"}
            </button>
            <button
              type="button"
              disabled={busy !== ""}
              onClick={signOutAll}
              title="Revoke sessions on every browser and device"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 px-3 py-1.5 text-xs font-semibold text-[#F6E4A7] hover:bg-white/15 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              {busy === "all" ? "Signing out all..." : "Sign out everywhere"}
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="border-t border-white/10 bg-[#150E50]"
        >
          <div className="mx-auto max-w-6xl px-6 flex flex-wrap gap-1 py-2">
            {navItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#C9A227] text-[#1B1361]"
                      : "text-[#DDD9F7] hover:bg-white/10"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
