"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Share, UploadCloud, WifiOff, X } from "lucide-react";
import {
  flushOfflineOutbox,
  listOfflineOutbox,
  onOutboxChange,
  type OfflineOutboxItem,
} from "@/lib/offline/draft-queue";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const VISIT_KEY = "quaso_visit_count_v1";
const DISMISS_INSTALL_KEY = "quaso_install_dismissed_v1";

export function PwaController() {
  const [online, setOnline] = useState(true);
  const [outbox, setOutbox] = useState<OfflineOutboxItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [deferredInstall, setDeferredInstall] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);

  const refreshOutbox = useCallback(async () => {
    setOutbox(await listOfflineOutbox());
  }, []);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await flushOfflineOutbox();
      await refreshOutbox();
    } finally {
      setSyncing(false);
    }
  }, [refreshOutbox]);

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    void refreshOutbox();

    // Track visits so install banner appears gently from the 2nd visit onward
    let visits = 1;
    try {
      visits = Number(localStorage.getItem(VISIT_KEY) || "0") + 1;
      localStorage.setItem(VISIT_KEY, String(visits));
    } catch {
      visits = 1;
    }

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((navigator as { standalone?: boolean }).standalone);
    const dismissed = (() => {
      try {
        return localStorage.getItem(DISMISS_INSTALL_KEY) === "1";
      } catch {
        return false;
      }
    })();

    const ua = navigator.userAgent || "";
    const ios = /iPad|iPhone|iPod/.test(ua) && !("MSStream" in window);
    setIsIosSafari(ios);
    if (!standalone && !dismissed && visits >= 2 && ios) {
      setShowInstallBanner(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstall(e as BeforeInstallPromptEvent);
      if (!standalone && !dismissed && visits >= 2) {
        setShowInstallBanner(true);
      }
    };

    const onOnline = () => {
      setOnline(true);
      void syncNow();
    };
    const onOffline = () => setOnline(false);

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const unsubOutbox = onOutboxChange(() => {
      void refreshOutbox();
    });

    // Register Service Worker & watch for new version waiting to activate
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(reg.waiting || installing);
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW failure in restricted preview contexts
        });
    }

    if (typeof navigator !== "undefined" && navigator.onLine) {
      void flushOfflineOutbox().then(() => refreshOutbox());
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      unsubOutbox();
    };
  }, [refreshOutbox, syncNow]);

  function applyUpdate() {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        window.location.reload();
      },
      { once: true }
    );
  }

  async function installApp() {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    const res = await deferredInstall.userChoice;
    if (res.outcome === "accepted") {
      setShowInstallBanner(false);
    }
    setDeferredInstall(null);
  }

  function dismissInstall() {
    setShowInstallBanner(false);
    try {
      localStorage.setItem(DISMISS_INSTALL_KEY, "1");
    } catch {
      // ignore
    }
  }

  return (
    <div className="no-print space-y-2 mb-4">
      {/* App Update Prompt */}
      {waitingWorker ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#CFCDE0] bg-[#1B1361] px-4 py-2.5 text-xs text-white shadow-sm"
        >
          <span className="font-semibold">A new version of ELM QA is ready.</span>
          <button
            type="button"
            onClick={applyUpdate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C9A227] px-3 py-1.5 font-bold text-[#1B1361] hover:opacity-95"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
            Refresh
          </button>
        </div>
      ) : null}

      {/* Offline / Outbox Queue Indicator */}
      {!online || outbox.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
            !online
              ? "border-[#F3D9A6] bg-[#FDF9EE] text-[#8A5300]"
              : "border-[#CFE5AE] bg-[#EEF6E2] text-[#24400A]"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {!online ? (
              <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <UploadCloud className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            )}
            <span>
              {!online
                ? `You are offline. ${outbox.length > 0 ? `${outbox.length} report(s) queued on this device.` : "Daily and non-observation notes can still be saved on this device."}`
                : `${outbox.length} queued offline report(s) waiting to be sent.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {outbox.length > 0 && online ? (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void syncNow()}
                className="rounded-xl bg-[#1B1361] px-3 py-1 font-semibold text-white disabled:opacity-50"
              >
                {syncing ? "Sending..." : "Send now"}
              </button>
            ) : null}
            <Link href="/reports/daily" className="underline font-semibold">
              Daily reports
            </Link>
          </div>
        </div>
      ) : null}

      {/* Gentle 2nd-visit Install Prompt (Chrome/Android or iOS Share instructions) */}
      {showInstallBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CFCDE0] bg-white px-4 py-2.5 text-xs shadow-xs">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="ELM QA icon"
              className="h-7 w-7 rounded-lg"
            />
            <div>
              <p className="font-bold text-[#1B1361]">Install ELM QA app</p>
              {isIosSafari && !deferredInstall ? (
                <p className="text-[11px] text-[#55536B] flex items-center gap-1">
                  On iPhone: tap <Share className="h-3 w-3 inline text-[#1B1361]" /> Share, then{" "}
                  <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <p className="text-[11px] text-[#55536B]">
                  Open faster from your home screen with offline daily draft support.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {deferredInstall ? (
              <button
                type="button"
                onClick={() => void installApp()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-3 py-1.5 font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                Install
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss install prompt"
              onClick={dismissInstall}
              className="rounded-lg p-1 text-[#55536B] hover:bg-[#EEEDF7]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
