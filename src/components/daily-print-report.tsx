"use client";

import { formatDateDMY } from "@/lib/qa/date-format";

export interface DailyPrintData {
  isNonObservation: boolean;
  officerName: string;
  officerRole?: string;
  campusLabel: string;
  sectionVisited?: string;
  visitDate: string;
  reportingTime: string;
  // Non-observation & general notes
  notesText: string;
  // Observation-only fields
  lateBusesText?: string;
  arrivalComments?: string;
  routineType?: string;
  routineStart?: string;
  routineEnd?: string;
  lessonsBegan?: string;
  routineComments?: string;
  cleanliness?: string;
  envComments?: string;
  snackBreak?: string;
  lunchBreak?: string;
  homeTime?: string;
  breaksComments?: string;
  schoolActivity?: string;
  activityDetails?: string;
  lessonsObservedCount?: number;
  dailyTarget?: number;
  lessonReason?: string;
  observedTeachers?: Array<{
    teacherName: string;
    detail?: string;
    percentage?: number | null;
  }>;
  teachersAbsent?: string;
  domains?: Array<{
    label: string;
    rating: string;
    note?: string;
  }>;
  redFlags?: string;
  greenFlags?: string;
  submittedAtLabel?: string;
}

export function isMainOfficeLocation(rawLocation: string | null | undefined): boolean {
  const parts = String(rawLocation || "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  return parts.length > 0 && parts.every((p) => p === "main office" || p === "main office (work day)");
}

function RatingPill({ value }: { value: string }) {
  const norm = value.trim().toLowerCase();
  const cls =
    norm === "good" || norm === "yes"
      ? "border-[#CFE5AE] bg-[#EEF6E2] text-[#24400A]"
      : norm === "poor" || norm === "no"
        ? "border-[#F1B7B1] bg-[#FDECEA] text-[#B42318]"
        : norm === "fair"
          ? "border-[#EBDDA8] bg-[#FDF9EE] text-[#8A5300]"
          : "border-[#D4D6E4] bg-[#F6F7FB] text-[#55536B]";
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${cls}`}>
      {value || "—"}
    </span>
  );
}

/**
 * Clean A4 Portrait print-only document for Daily Reports.
 * Renders formatted executive sections instead of editable web form inputs.
 */
export function DailyPrintReport({ data }: { data: DailyPrintData }) {
  const mainOfficeOnly = isMainOfficeLocation(data.campusLabel);
  const headingTitle = mainOfficeOnly ? "Daily Report" : "Daily Campus Report";
  const visitTypeLabel = data.isNonObservation
    ? mainOfficeOnly
      ? "Main Office Work Day"
      : "Campus Visit"
    : "Observation Visit";
  const visitDateDisplay = data.visitDate ? formatDateDMY(data.visitDate) : "—";

  return (
    <div className="hidden print-only space-y-4 text-[#18153A]">
      {/* Official ELM International Schools Letterhead */}
      <div className="border-b-2 border-[#1B1361] pb-2.5">
        <div className="flex items-center justify-between gap-4 border-b border-[#C9A227] pb-2">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/elm-crest.png"
              alt="ELM International Schools"
              className="h-11 w-11 rounded-lg border border-[#E4E6F0] bg-white object-contain p-0.5"
            />
            <div>
              <p className="font-serif text-base font-extrabold tracking-wide text-[#1B1361] uppercase leading-tight">
                ELM International Schools
              </p>
              <p className="text-[10.5px] font-semibold tracking-wider text-[#7A5F0A] uppercase">
                Quality Assurance and Standards Department
              </p>
            </div>
          </div>
          <div className="text-right text-[10.5px] font-medium text-[#374151] tabular-nums leading-snug">
            <p className="font-bold text-[#1B1361]">Visit Date: {visitDateDisplay}</p>
            <p>Reporting Time: {data.reportingTime || "—"} EAT</p>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-bold text-[#1B1361]">{headingTitle}</h2>
          <span className="rounded-full border border-[#CFCDE0] bg-[#EEEDF7] px-3 py-0.5 text-[10.5px] font-bold text-[#1B1361]">
            {visitTypeLabel}
          </span>
        </div>
      </div>

      {/* Structured 2x2 Visit Metadata Card */}
      <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#D8DCEB] bg-[#FAFBFD] p-3 text-[11px]">
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#55536B]">
            Officer
          </p>
          <p className="font-semibold text-[#1B1361] mt-0.5">
            {data.officerName || "QUASO Officer"}
            {data.officerRole ? ` · ${data.officerRole}` : ""}
          </p>
        </div>
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#55536B]">
            Location
          </p>
          <p className="font-semibold text-[#18153A] mt-0.5">
            {data.campusLabel || "Not specified"}
            {!data.isNonObservation && data.sectionVisited ? ` (${data.sectionVisited})` : ""}
          </p>
        </div>
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#55536B]">
            Visit Date &amp; Time
          </p>
          <p className="font-semibold text-[#18153A] tabular-nums mt-0.5">
            {visitDateDisplay} · {data.reportingTime || "—"}
          </p>
        </div>
        <div>
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#55536B]">
            Visit Type
          </p>
          <p className="font-semibold text-[#18153A] mt-0.5">
            {visitTypeLabel}
            {!data.isNonObservation && typeof data.lessonsObservedCount === "number"
              ? ` · ${data.lessonsObservedCount} lesson(s) observed`
              : ""}
          </p>
        </div>
      </div>

      {data.isNonObservation ? (
        /* Non-Observation Report: No numbering on Daily Report & Highlights, NO Classroom Observations title */
        <div className="space-y-3.5">
          <section className="rounded-xl border border-[#D8DCEB] bg-white p-4 space-y-2">
            <h3 className="font-serif text-sm font-bold text-[#1B1361]">
              Daily Report &amp; Highlights
            </h3>
            <div className="rounded-lg border-l-4 border-[#1B1361] bg-[#F8F9FC] p-3 text-xs leading-relaxed whitespace-pre-wrap text-[#18153A]">
              {data.notesText?.trim() || "No visit notes recorded."}
            </div>
          </section>

          {data.redFlags?.trim() || data.greenFlags?.trim() ? (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#F1B7B1] bg-[#FEF3F2] p-3 space-y-1">
                <p className="font-bold text-[#B42318]">Red Flags</p>
                <p className="whitespace-pre-wrap text-[#18153A]">
                  {data.redFlags?.trim() || "None logged."}
                </p>
              </div>
              <div className="rounded-xl border border-[#CFE5AE] bg-[#EEF6E2] p-3 space-y-1">
                <p className="font-bold text-[#24400A]">Green Flags</p>
                <p className="whitespace-pre-wrap text-[#18153A]">
                  {data.greenFlags?.trim() || "None logged."}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        /* Observation Visit: Clean structured A4 report tables */
        <div className="space-y-3 text-[11px]">
          {/* 1. Arrival & Morning Routine */}
          <section className="print-avoid-break rounded-xl border border-[#D8DCEB] bg-white p-3.5 space-y-2">
            <h3 className="font-serif text-xs font-bold text-[#1B1361]">
              1. Arrival, Late Buses &amp; Morning Routine
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <p>
                <strong className="text-[#55536B]">Late buses:</strong>{" "}
                {data.lateBusesText?.trim() || "None recorded"}
              </p>
              <p>
                <strong className="text-[#55536B]">Routine:</strong>{" "}
                {data.routineType || "Not Recorded"}
                {data.routineStart || data.routineEnd
                  ? ` (${data.routineStart || "—"} – ${data.routineEnd || "—"})`
                  : ""}
              </p>
              <p>
                <strong className="text-[#55536B]">Lessons began:</strong>{" "}
                {data.lessonsBegan || "—"}
              </p>
              <p>
                <strong className="text-[#55536B]">School activity:</strong>{" "}
                {data.schoolActivity || "None"}
                {data.activityDetails ? ` — ${data.activityDetails}` : ""}
              </p>
            </div>
            {data.arrivalComments || data.routineComments ? (
              <p className="rounded bg-[#F8F9FC] px-2.5 py-1.5 text-[10.5px] text-[#374151]">
                {[data.arrivalComments, data.routineComments].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </section>

          {/* 2. Environment & Break Supervision */}
          <section className="print-avoid-break rounded-xl border border-[#D8DCEB] bg-white p-3.5 space-y-2">
            <h3 className="font-serif text-xs font-bold text-[#1B1361]">
              2. Learning Environment &amp; Pupil Supervision
            </h3>
            <div className="grid grid-cols-4 gap-2">
              <div className="rounded-lg bg-[#FAFBFD] p-2">
                <p className="text-[9.5px] text-[#55536B]">Cleanliness</p>
                <div className="mt-1">
                  <RatingPill value={data.cleanliness || "—"} />
                </div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] p-2">
                <p className="text-[9.5px] text-[#55536B]">Snack break</p>
                <div className="mt-1">
                  <RatingPill value={data.snackBreak || "—"} />
                </div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] p-2">
                <p className="text-[9.5px] text-[#55536B]">Lunch break</p>
                <div className="mt-1">
                  <RatingPill value={data.lunchBreak || "—"} />
                </div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] p-2">
                <p className="text-[9.5px] text-[#55536B]">Home time</p>
                <div className="mt-1">
                  <RatingPill value={data.homeTime || "—"} />
                </div>
              </div>
            </div>
            {data.envComments || data.breaksComments ? (
              <p className="rounded bg-[#F8F9FC] px-2.5 py-1.5 text-[10.5px] text-[#374151]">
                {[data.envComments, data.breaksComments].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </section>

          {/* 3. Quality Checks (5 Domains) */}
          {data.domains && data.domains.length > 0 ? (
            <section className="print-avoid-break rounded-xl border border-[#D8DCEB] bg-white p-3.5 space-y-2">
              <h3 className="font-serif text-xs font-bold text-[#1B1361]">
                3. Quality Checks &amp; Attendance
              </h3>
              <table className="w-full border-collapse text-[10.5px]">
                <thead>
                  <tr className="border-b border-[#E4E6F0] bg-[#F4F5FA] text-[#1B1361]">
                    <th className="p-1.5 text-left">Domain</th>
                    <th className="p-1.5 text-left w-24">Rating</th>
                    <th className="p-1.5 text-left">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEDF5]">
                  {data.domains.map((dom) => (
                    <tr key={dom.label}>
                      <td className="p-1.5 font-semibold">{dom.label}</td>
                      <td className="p-1.5">
                        <RatingPill value={dom.rating} />
                      </td>
                      <td className="p-1.5 text-[#374151]">{dom.note?.trim() || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[10.5px]">
                <strong className="text-[#55536B]">Teachers absent:</strong>{" "}
                {data.teachersAbsent?.trim() || "None recorded"}
              </p>
            </section>
          ) : null}

          {/* 4. Classroom Observations Summary */}
          <section className="print-avoid-break rounded-xl border border-[#D8DCEB] bg-white p-3.5 space-y-2">
            <h3 className="font-serif text-xs font-bold text-[#1B1361]">
              4. Classroom Observations ({data.lessonsObservedCount ?? 0}
              {data.dailyTarget ? ` / ${data.dailyTarget} target` : ""})
            </h3>
            {data.observedTeachers && data.observedTeachers.length > 0 ? (
              <div className="grid grid-cols-3 gap-2">
                {data.observedTeachers.map((t, i) => (
                  <div
                    key={`${t.teacherName}-${i}`}
                    className="rounded-lg border border-[#E4E6F0] bg-[#FAFBFD] px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{t.teacherName}</p>
                      {t.detail ? (
                        <p className="text-[9.5px] text-[#55536B] truncate">{t.detail}</p>
                      ) : null}
                    </div>
                    {typeof t.percentage === "number" ? (
                      <span className="font-bold text-[#1B1361] tabular-nums">
                        {t.percentage}%
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[#55536B]">
                No observations recorded for this visit.
                {data.lessonReason ? ` Reason: ${data.lessonReason}` : ""}
              </p>
            )}
            {data.lessonReason && data.observedTeachers && data.observedTeachers.length > 0 ? (
              <p className="text-[10.5px] text-[#8A5300]">
                <strong>Target variance note:</strong> {data.lessonReason}
              </p>
            ) : null}
          </section>

          {/* 5. Flags & General Remarks */}
          <section className="print-avoid-break rounded-xl border border-[#D8DCEB] bg-white p-3.5 space-y-2">
            <h3 className="font-serif text-xs font-bold text-[#1B1361]">
              5. General Remarks, Red Flags &amp; Green Flags
            </h3>
            <p className="rounded bg-[#F8F9FC] p-2.5 whitespace-pre-wrap text-[#18153A]">
              {data.notesText?.trim() || "No general notes recorded."}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-[#F1B7B1] bg-[#FEF3F2] p-2.5">
                <p className="font-bold text-[#B42318]">Red Flags</p>
                <p className="mt-0.5 whitespace-pre-wrap">
                  {data.redFlags?.trim() || "None logged."}
                </p>
              </div>
              <div className="rounded-lg border border-[#CFE5AE] bg-[#EEF6E2] p-2.5">
                <p className="font-bold text-[#24400A]">Green Flags</p>
                <p className="mt-0.5 whitespace-pre-wrap">
                  {data.greenFlags?.trim() || "None logged."}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Official Department Sign-Off Footer */}
      <div className="border-t border-[#D8DCEB] pt-2 text-[9.5px] text-[#55536B] flex items-center justify-between">
        <span>ELM International Schools · Quality Assurance and Standards Department</span>
        <span className="tabular-nums">
          {data.submittedAtLabel || `Visit Date: ${visitDateDisplay}`}
        </span>
      </div>
    </div>
  );
}
