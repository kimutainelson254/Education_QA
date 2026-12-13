import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F6F7FB] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#E4E6F0] bg-white p-8 shadow-sm text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEEDF7] text-[#1B1361]">
          <Compass className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-xl font-bold text-[#1B1361]">Page not found</h1>
          <p className="text-xs text-[#55536B] leading-relaxed">
            That QA dashboard address does not exist or has moved. Return to Overview to continue.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
        >
          Go to Overview
        </Link>
      </div>
    </div>
  );
}
