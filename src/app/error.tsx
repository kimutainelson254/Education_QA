"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const refCode = error.digest || "ELM-ERR";

  useEffect(() => {
    console.error(`[${refCode}]`, error.message);
  }, [error, refCode]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#F1B7B1] bg-white p-6 shadow-sm space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECEA] text-[#B42318]">
          <AlertTriangle className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-xl font-bold text-[#1B1361]">
            Something went wrong loading this page
          </h1>
          <p className="text-xs text-[#55536B] leading-relaxed">
            Your saved work in D1 is safe. Try reloading this view or return to the overview.
          </p>
          <p className="text-[11px] font-mono text-[#55536B]">
            Reference: <strong className="text-[#1B1361]">{refCode}</strong>
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center rounded-xl border border-[#D4D6E4] bg-white px-4 py-2 text-xs font-semibold text-[#1B1361] hover:bg-[#EEEDF7]"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
