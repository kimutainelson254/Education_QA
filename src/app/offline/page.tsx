import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-[#F6F7FB] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#E4E6F0] bg-white p-8 shadow-sm text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEEDF7] text-[#1B1361]">
          <WifiOff className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-xl font-bold text-[#1B1361]">You are offline</h1>
          <p className="text-xs text-[#55536B] leading-relaxed">
            Your connection dropped. Any Daily Visit or Non-Observation notes already opened on this device are kept safely in your offline queue and will send automatically once you reconnect.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <Link
            href="/reports/daily"
            className="rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            Open daily report form
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-[#D4D6E4] bg-white px-4 py-2 text-xs font-semibold text-[#1B1361]"
          >
            Try Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
