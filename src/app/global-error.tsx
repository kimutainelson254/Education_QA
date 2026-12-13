"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const refCode = error.digest || "ELM-GLOBAL";

  useEffect(() => {
    console.error(`[${refCode}]`, error.message);
  }, [error, refCode]);

  return (
    <html lang="en-GB">
      <body className="min-h-screen bg-[#F6F7FB] text-[#18153A] flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-[#F1B7B1] bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECEA] text-[#B42318]">
            <AlertTriangle className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl font-bold text-[#1B1361]">
              The dashboard hit an unexpected problem
            </h1>
            <p className="text-xs text-[#55536B] leading-relaxed">
              Press Try again below. If this repeats, quote reference code{" "}
              <strong className="font-mono text-[#1B1361]">{refCode}</strong> to the Head of QA.
            </p>
          </div>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B1361] px-5 py-2.5 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
