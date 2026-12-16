"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APP_B_MARKS_ROLES,
  APP_B_OBS_TYPES,
  APP_B_OBSERVER_GROUPS,
  APP_B_OBSERVER_TITLES,
  APP_B_RUBRICS,
  APP_B_SCHOOL_DATA,
  APP_B_TITLE_OPTIONS,
  classHintForRubric,
  getRotationalElmCode,
  normalizeTeacherLookupKey,
  rubricTypeForSection,
  validateTwoPartTeacherName,
  type RubricKey,
} from "@/lib/qa/app-b-rubrics";
import { todayNairobiIso } from "@/lib/qa/rules";
import {
  createZipOfObservationPdfs,
  renderAppBPdfBlob,
  shortObsFileName,
  triggerBlobDownload,
  type AppBPdfObservationInput,
} from "@/lib/qa/app-b-pdf";

const AUTO_DRAFT_KEY = "elm_obs_draft";
const DRAFTS_KEY = "elm_saved_drafts";
const MANUAL_TEACHER_LABEL = "✏️ Teacher not listed – type name";
const MANUAL_OBSERVER_LABEL = "✏️ Other (NO TEACHERS ALLOWED) – type name";
const NA_TEXT = "N/A – not applicable to this lesson.";

interface SavedDraftRowState {
  d: number;
  i: number;
  ex: boolean;
  score: string | null;
  remarkHtml: string;
}

interface SavedDraftEntry {
  id: string;
  timestamp: number;
  displayTitle: string;
  fields: {
    campusSelect: string;
    sectionSelect: string;
    teacherSelect: string;
    fManualTeacher: string;
    fDate: string;
    fSubject: string;
    fTimeIn: string;
    fTimeOut: string;
    fClass: string;
    fLesson: string;
    fLearners: string;
    fObserver: string;
    fManualObserver: string;
    fTitle: string;
    fType: string;
  };
  rubricType: string;
  rows: SavedDraftRowState[];
  generalHtml: string;
}

interface MetaResponse {
  schoolData?: Record<string, Record<string, string[]>>;
  observerGroups?: Array<{ label: string; names: string[] }>;
  observerTitles?: Record<string, string>;
  currentUser?: {
    name: string;
    email: string;
    role: string;
    campusScope: string;
    defaultObserverTitle: string;
    isHod: boolean;
    readOnlyPreview: boolean;
  };
}

function cleanName(n: string): string {
  return String(n || "").replace(/\s+/g, " ").trim();
}

function parseDmyToIso(str: string): string {
  const m = String(str || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1900 || yyyy > 2100) return "";
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yyyy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) {
    return "";
  }
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function isoToDmy(iso: string): string {
  const m = String(iso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

function fmtDateDMY(v: number | string | Date): string {
  if (!v) return "";
  if (v instanceof Date || typeof v === "number") {
    const dt = v instanceof Date ? v : new Date(v);
    if (isNaN(dt.getTime())) return "";
    const d = String(dt.getDate()).padStart(2, "0");
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const y = dt.getFullYear();
    const hrs = String(dt.getHours()).padStart(2, "0");
    const mins = String(dt.getMinutes()).padStart(2, "0");
    return `${d}/${m}/${y} ${hrs}:${mins}`;
  }
  return String(v);
}

function aiTextToHtml(text: string): string {
  const esc = String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return esc
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/^\s*[-*]\s+/gm, "• ");
}

function makeObsId(): string {
  return "obs_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function ObservationRubricForm({
  onSaved,
}: {
  onSaved?: () => void;
}) {
  const [schoolData, setSchoolData] = useState<Record<string, Record<string, string[]>>>(
    APP_B_SCHOOL_DATA
  );
  const [observerGroups, setObserverGroups] = useState(APP_B_OBSERVER_GROUPS);
  const [observerTitles, setObserverTitles] = useState<Record<string, string>>(
    APP_B_OBSERVER_TITLES
  );
  const [currentUser, setCurrentUser] = useState<MetaResponse["currentUser"] | null>(null);

  const [obsId, setObsId] = useState<string>(() => makeObsId());
  const [campus, setCampus] = useState("");
  const [section, setSection] = useState("");
  const [teacher, setTeacher] = useState("");
  const [manualTeacher, setManualTeacher] = useState("");
  const [cleanedTeacherName, setCleanedTeacherName] = useState("");
  const [dateIso, setDateIso] = useState("");
  const [dateDisplay, setDateDisplay] = useState("");
  const [subject, setSubject] = useState("");
  const [timeIn, setTimeIn] = useState("");
  const [timeOut, setTimeOut] = useState("");
  const [className, setClassName] = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [learners, setLearners] = useState("");
  const [observer, setObserver] = useState("");
  const [manualObserver, setManualObserver] = useState("");
  const [observerTitle, setObserverTitle] = useState("");
  const [obsType, setObsType] = useState("");

  // Rubric state: keyed by `${d}-${i}`
  const [scoresMap, setScoresMap] = useState<Record<string, number>>({});
  const [excludedMap, setExcludedMap] = useState<Record<string, boolean>>({});
  const [submittedOK, setSubmittedOK] = useState(false);
  const [testSubmittedOK, setTestSubmittedOK] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTestMode, setIsTestMode] = useState(false);
  const [confirmedElmCode, setConfirmedElmCode] = useState("");
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraftEntry[]>([]);
  const [draftsModalOpen, setDraftsModalOpen] = useState(false);

  const [banner, setBanner] = useState<{ msg: string; type: "" | "green" | "red" }>({
    msg: "",
    type: "",
  });
  const [statusText, setStatusText] = useState<{ msg: string; bad: boolean }>({
    msg: "",
    bad: false,
  });
  const [zipBusy, setZipBusy] = useState(false);
  const [zipRetryLabel, setZipRetryLabel] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const remarkRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const generalRef = useRef<HTMLDivElement | null>(null);
  const lessonRef = useRef<HTMLTextAreaElement | null>(null);
  const dateDisplayRef = useRef<HTMLInputElement | null>(null);
  const campusRef = useRef<HTMLSelectElement | null>(null);
  const sectionRef = useRef<HTMLSelectElement | null>(null);
  const teacherRef = useRef<HTMLSelectElement | null>(null);
  const manualTeacherRef = useRef<HTMLInputElement | null>(null);
  const cleanupTeacherRef = useRef<HTMLInputElement | null>(null);
  const subjectRef = useRef<HTMLInputElement | null>(null);
  const timeInRef = useRef<HTMLInputElement | null>(null);
  const timeOutRef = useRef<HTMLInputElement | null>(null);
  const classRef = useRef<HTMLInputElement | null>(null);
  const learnersRef = useRef<HTMLInputElement | null>(null);
  const observerRef = useRef<HTMLSelectElement | null>(null);
  const manualObserverRef = useRef<HTMLInputElement | null>(null);
  const titleRef = useRef<HTMLSelectElement | null>(null);
  const typeRef = useRef<HTMLSelectElement | null>(null);
  const pdfLockRef = useRef<Promise<unknown>>(Promise.resolve());

  const currentRubricType: RubricKey | "" = useMemo(
    () => (section ? rubricTypeForSection(section) : ""),
    [section]
  );

  const rubricDef = useMemo(
    () => (currentRubricType ? APP_B_RUBRICS[currentRubricType] : []),
    [currentRubricType]
  );

  const sectionList = useMemo(
    () => (campus && schoolData[campus] ? Object.keys(schoolData[campus]) : []),
    [campus, schoolData]
  );

  const teacherList = useMemo(
    () => (campus && section && schoolData[campus]?.[section] ? schoolData[campus][section] : []),
    [campus, section, schoolData]
  );

  const activeObserverName = useMemo(
    () => (observer === "manual" ? cleanName(manualObserver) : observer),
    [observer, manualObserver]
  );

  const isMarksRole = useMemo(
    () => (APP_B_MARKS_ROLES as readonly string[]).includes(observerTitle),
    [observerTitle]
  );

  const isHodUser = useMemo(
    () =>
      Boolean(currentUser?.isHod) ||
      activeObserverName.toLowerCase() === "kimutai nelson",
    [currentUser?.isHod, activeObserverName]
  );

  const inputsDisabled = submittedOK;

  const selectedTeacherValidation = useMemo(() => {
    if (!teacher || teacher === "manual") return null;
    return validateTwoPartTeacherName(teacher);
  }, [teacher]);

  const needsTeacherCleanup = Boolean(
    selectedTeacherValidation && !selectedTeacherValidation.valid
  );

  const displayYear = useMemo(() => {
    if (/^\d{4}/.test(dateIso)) return dateIso.slice(0, 4);
    return todayNairobiIso().slice(0, 4);
  }, [dateIso]);

  const { earned, possible, percentage } = useMemo(() => {
    let e = 0;
    let p = 0;
    rubricDef.forEach((dom, dIdx) => {
      dom.indicators.forEach((_ind, iIdx) => {
        const k = `${dIdx}-${iIdx}`;
        if (!excludedMap[k]) {
          p += 3;
          if (scoresMap[k] !== undefined) e += scoresMap[k];
        }
      });
    });
    const pct = p === 0 ? "0" : ((e / p) * 100).toFixed(1);
    return { earned: e, possible: p, percentage: pct };
  }, [rubricDef, excludedMap, scoresMap]);

  // Warn on reload during active save
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSaving) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isSaving]);

  // Auto-resize lesson title
  const autoResizeLesson = useCallback(() => {
    const el = lessonRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    autoResizeLesson();
  }, [lessonTitle, autoResizeLesson]);

  const readDraftsFromStorage = useCallback((): SavedDraftEntry[] => {
    try {
      const parsed = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, []);

  const persistDrafts = useCallback((next: SavedDraftEntry[]) => {
    setSavedDrafts(next);
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  // Load dynamic campus/teacher/user metadata & drafts on mount
  useEffect(() => {
    let cancelled = false;
    const initTimer = window.setTimeout(() => {
      if (cancelled) return;
      setSavedDrafts(readDraftsFromStorage());
      try {
        const raw = localStorage.getItem(AUTO_DRAFT_KEY);
        if (!raw) {
          const today = todayNairobiIso();
          setDateIso(today);
          setDateDisplay(isoToDmy(today));
          return;
        }
        const saved = JSON.parse(raw) as {
          id?: string;
          teacher?: string;
          date?: string;
          _ui?: Omit<SavedDraftEntry, "id" | "timestamp" | "displayTitle">;
        };
        if (!saved?._ui?.fields) return;
        if (saved.id) setObsId(saved.id);
        const f = saved._ui.fields;
        setCampus(f.campusSelect || "");
        setSection(f.sectionSelect || "");
        setTeacher(f.teacherSelect || "");
        setManualTeacher(f.fManualTeacher || "");
        setDateIso(f.fDate || "");
        setDateDisplay(isoToDmy(f.fDate || ""));
        setSubject(f.fSubject || "");
        setTimeIn(f.fTimeIn || "");
        setTimeOut(f.fTimeOut || "");
        setClassName(f.fClass || "");
        setLessonTitle(f.fLesson || "");
        setLearners(f.fLearners || "");
        setObserver(f.fObserver || "");
        setManualObserver(f.fManualObserver || "");
        setObserverTitle(f.fTitle || "");
        setObsType(f.fType || "");

        const nextScores: Record<string, number> = {};
        const nextEx: Record<string, boolean> = {};
        for (const r of saved._ui.rows || []) {
          const key = `${r.d}-${r.i}`;
          if (r.ex) nextEx[key] = true;
          else if (r.score !== null && r.score !== undefined && r.score !== "") {
            nextScores[key] = Number(r.score);
          }
        }
        setScoresMap(nextScores);
        setExcludedMap(nextEx);

        window.setTimeout(() => {
          for (const r of saved._ui?.rows || []) {
            const el = remarkRefs.current[`${r.d}-${r.i}`];
            if (el) el.innerHTML = r.remarkHtml || "";
          }
          if (generalRef.current) {
            generalRef.current.innerHTML = saved._ui?.generalHtml || "";
          }
        }, 60);

        setBanner({
          msg: `Restored unsent observation for ${saved.teacher || "teacher"} (${
            isoToDmy(saved.date || "") || saved.date || "no date"
          }). Check your connection and click Submit.`,
          type: "red",
        });
      } catch {
        // ignore corrupted draft
      }
    }, 0);

    (async () => {
      try {
        const res = await fetch("/api/observations/meta");
        if (!res.ok) return;
        const json = (await res.json()) as MetaResponse;
        if (cancelled) return;
        if (json.schoolData) setSchoolData(json.schoolData);
        if (json.observerGroups) setObserverGroups(json.observerGroups);
        if (json.observerTitles) setObserverTitles(json.observerTitles);
        if (json.currentUser) {
          setCurrentUser(json.currentUser);
          const hasAuto = Boolean(localStorage.getItem(AUTO_DRAFT_KEY));
          if (!hasAuto && json.currentUser.name) {
            const allKnownNames = (json.observerGroups || APP_B_OBSERVER_GROUPS).flatMap((g) => g.names);
            const canonicalObs =
              allKnownNames.find(
                (n) => n.trim().toLowerCase() === json.currentUser!.name.trim().toLowerCase()
              ) || json.currentUser.name;
            setObserver((prev) => prev || canonicalObs);
            setObserverTitle((prev) => prev || json.currentUser!.defaultObserverTitle || "");
            if (
              json.currentUser.campusScope &&
              json.currentUser.campusScope !== "All" &&
              json.schoolData?.[json.currentUser.campusScope]
            ) {
              const scopeCampus = json.currentUser.campusScope;
              setCampus((prev) => prev || scopeCampus);
              const secs = Object.keys(json.schoolData[scopeCampus] || {});
              if (secs.length === 1) {
                setSection((prev) => prev || secs[0]);
              }
            }
          }
        }
      } catch {
        // Fallback silently to bundled schoolData
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
    };
  }, [readDraftsFromStorage]);

  // Ensure observer dropdown contains currentUser.name if not in static list
  const effectiveObserverGroups = useMemo(() => {
    const groups = observerGroups.map((g) => ({ ...g, names: [...g.names] }));
    if (currentUser?.name) {
      const allKnown = new Set(groups.flatMap((g) => g.names.map((n) => n.trim().toLowerCase())));
      if (!allKnown.has(currentUser.name.trim().toLowerCase())) {
        const isPrincipal = currentUser.defaultObserverTitle === "Principal";
        const targetLabel =
          currentUser.role === "Principal / Headteacher"
            ? isPrincipal
              ? "Principals"
              : "Headteachers"
            : "Quality Assurance";
        const grp = groups.find((g) => g.label === targetLabel) || groups[0];
        if (grp) grp.names.unshift(currentUser.name);
      }
    }
    return groups;
  }, [observerGroups, currentUser]);

  function execFormat(cmd: string) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const n = sel.anchorNode;
    const parent = n ? (n.nodeType === 1 ? (n as HTMLElement) : n.parentElement) : null;
    const el = parent?.closest(".remark-box, .summary-textarea");
    if (!el || el.getAttribute("contenteditable") !== "true") return;
    document.execCommand(cmd, false, undefined);
  }

  function handleRichPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const txt = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, txt);
  }

  function teacherInCurrentList(c: string, s: string, name: string): boolean {
    const list = schoolData[c]?.[s] || [];
    const target = normalizeTeacherLookupKey(name);
    return list.some((t) => normalizeTeacherLookupKey(t) === target);
  }

  function handleRatingClick(dIdx: number, iIdx: number, score: 0 | 1 | 2 | 3) {
    if (inputsDisabled) return;
    const k = `${dIdx}-${iIdx}`;
    if (excludedMap[k]) return;
    setScoresMap((prev) => ({ ...prev, [k]: score }));
    const autoText = rubricDef[dIdx]?.indicators[iIdx]?.scores[score] || "";
    const el = remarkRefs.current[k];
    if (el) el.textContent = autoText;
  }

  function handleExcludeToggle(dIdx: number, iIdx: number, checked: boolean) {
    if (inputsDisabled) return;
    const k = `${dIdx}-${iIdx}`;
    setExcludedMap((prev) => ({ ...prev, [k]: checked }));
    const el = remarkRefs.current[k];
    if (checked) {
      setScoresMap((prev) => {
        const next = { ...prev };
        delete next[k];
        return next;
      });
      if (el) el.textContent = "Excluded from scoring.";
    } else {
      if (el) el.textContent = "";
    }
  }

  function collectObservation(): {
    payload: {
      id: string;
      submittedAt: string;
      campus: string;
      section: string;
      teacher: string;
      originalTeacherName: string;
      newTeacher: boolean;
      rubric: string;
      obsType: string;
      date: string;
      timeIn: string;
      timeOut: string;
      observer: string;
      observerTitle: string;
      subject: string;
      className: string;
      lessonTitle: string;
      learners: string;
      earned: number;
      possible: number;
      percentage: number | string;
      rated: number;
      excluded: number;
      notRated: number;
      general: string;
      items: Array<{
        domain: string;
        indicator: string;
        score: number | string;
        status: "Scored" | "Excluded" | "Not rated";
        remark: string;
      }>;
    };
    pdfInput: AppBPdfObservationInput;
    uiSnapshot: Omit<SavedDraftEntry, "id" | "timestamp" | "displayTitle">;
  } {
    let calcEarned = 0;
    let calcPossible = 0;
    let rated = 0;
    let excluded = 0;
    let notRated = 0;

    const items: Array<{
      domain: string;
      indicator: string;
      score: number | string;
      status: "Scored" | "Excluded" | "Not rated";
      remark: string;
    }> = [];
    const pdfItems: AppBPdfObservationInput["items"] = [];
    const rowsSnap: SavedDraftRowState[] = [];

    rubricDef.forEach((dom, dIdx) => {
      dom.indicators.forEach((ind, iIdx) => {
        const k = `${dIdx}-${iIdx}`;
        const ex = Boolean(excludedMap[k]);
        const scVal = scoresMap[k];
        const el = remarkRefs.current[k];
        const remarkText = el ? (el.innerText || "").replace(/\u00a0/g, " ").trim() : "";
        const remarkHtml = el ? el.innerHTML : "";

        let status: "Scored" | "Excluded" | "Not rated";
        let score: number | string = "";
        if (ex) {
          status = "Excluded";
          excluded++;
        } else {
          calcPossible += 3;
          if (scVal !== undefined) {
            score = scVal;
            calcEarned += scVal;
            rated++;
            status = "Scored";
          } else {
            status = "Not rated";
            notRated++;
          }
        }

        items.push({
          domain: dom.title,
          indicator: ind.name,
          score,
          status,
          remark: remarkText,
        });
        pdfItems.push({
          domain: dom.title,
          indicator: ind.name,
          score,
          status,
          remarkHtml,
        });
        rowsSnap.push({
          d: dIdx,
          i: iIdx,
          ex,
          score: scVal !== undefined ? String(scVal) : null,
          remarkHtml,
        });
      });
    });

    const isCleanupEdit = Boolean(
      teacher && teacher !== "manual" && !validateTwoPartTeacherName(teacher).valid
    );
    const realTeacher =
      teacher === "manual"
        ? cleanName(manualTeacher)
        : isCleanupEdit
          ? cleanName(cleanedTeacherName)
          : teacher;
    const generalText = generalRef.current
      ? (generalRef.current.innerText || "").replace(/\u00a0/g, " ").trim()
      : "";
    const generalHtml = generalRef.current ? generalRef.current.innerHTML : "";
    const pctVal = calcPossible ? Math.round((calcEarned / calcPossible) * 1000) / 10 : "";

    const payload = {
      id: obsId,
      submittedAt: fmtDateDMY(new Date()),
      campus,
      section,
      teacher: realTeacher,
      originalTeacherName: isCleanupEdit ? teacher : "",
      newTeacher:
        teacher === "manual" &&
        Boolean(cleanName(manualTeacher)) &&
        !teacherInCurrentList(campus, section, manualTeacher),
      rubric: items.length ? currentRubricType : "",
      obsType,
      date: dateIso,
      timeIn,
      timeOut,
      observer: activeObserverName,
      observerTitle,
      subject: cleanName(subject),
      className: cleanName(className),
      lessonTitle: cleanName(lessonTitle),
      learners: learners.trim(),
      earned: calcEarned,
      possible: calcPossible,
      percentage: pctVal,
      rated,
      excluded,
      notRated,
      general: generalText,
      items,
    };

    const pdfInput: AppBPdfObservationInput = {
      id: obsId,
      campus,
      section,
      teacher: realTeacher,
      rubric: currentRubricType || "Lower",
      obsType,
      date: dateIso,
      timeIn,
      timeOut,
      observer: activeObserverName,
      observerTitle,
      subject: cleanName(subject),
      className: cleanName(className),
      lessonTitle: cleanName(lessonTitle),
      learners: learners.trim(),
      earned: calcEarned,
      possible: calcPossible,
      percentage: pctVal,
      generalHtml,
      elmCode: confirmedElmCode || getRotationalElmCode(dateIso),
      items: pdfItems,
    };

    const uiSnapshot = {
      fields: {
        campusSelect: campus,
        sectionSelect: section,
        teacherSelect: teacher,
        fManualTeacher: manualTeacher.trim(),
        fDate: dateIso,
        fSubject: subject,
        fTimeIn: timeIn,
        fTimeOut: timeOut,
        fClass: className,
        fLesson: lessonTitle,
        fLearners: learners,
        fObserver: observer,
        fManualObserver: manualObserver,
        fTitle: observerTitle,
        fType: obsType,
      },
      rubricType: currentRubricType,
      rows: rowsSnap,
      generalHtml,
    };

    return { payload, pdfInput, uiSnapshot };
  }

  function validateForm(d: ReturnType<typeof collectObservation>["payload"]): boolean {
    const dispVal = dateDisplay.trim();
    const dateOk =
      /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "").trim()) &&
      (!dispVal || Boolean(parseDmyToIso(dispVal)));

    const checks: Array<[boolean, string, { focus(): void } | null]> = [
      [!d.campus, "Campus", campusRef.current],
      [!d.section, "Section", sectionRef.current],
      [
        !d.teacher,
        "Teacher",
        teacher === "manual"
          ? manualTeacherRef.current
          : needsTeacherCleanup
            ? cleanupTeacherRef.current
            : teacherRef.current,
      ],
      [!dateOk, "Date (dd/mm/yyyy)", dateDisplayRef.current],
      [!d.subject, "Subject Observed", subjectRef.current],
      [!/^\d{2}:\d{2}$/.test(String(d.timeIn || "").trim()), "Time In", timeInRef.current],
      [!/^\d{2}:\d{2}$/.test(String(d.timeOut || "").trim()), "Time Out", timeOutRef.current],
      [!d.className, "Class", classRef.current],
      [!d.lessonTitle, "Lesson Title", lessonRef.current],
      [
        !d.learners || !/^\d+$/.test(String(d.learners).trim()) || Number(d.learners) < 1,
        "No. of Learners",
        learnersRef.current,
      ],
      [
        !d.observer,
        "Observer Name",
        observer === "manual" ? manualObserverRef.current : observerRef.current,
      ],
      [!d.observerTitle, "Observer Title", titleRef.current],
      [!d.obsType, "Observation Type", typeRef.current],
    ];

    const missing = checks.filter((c) => c[0]);
    if (missing.length) {
      alert("Please complete: " + missing.map((c) => c[1]).join(", "));
      missing[0][2]?.focus();
      return false;
    }

    if (d.timeOut <= d.timeIn) {
      alert("Time Out must be later than Time In.");
      timeOutRef.current?.focus();
      return false;
    }

    const nameCheck = validateTwoPartTeacherName(d.teacher);
    if (!nameCheck.valid) {
      alert(nameCheck.message);
      if (teacher === "manual") manualTeacherRef.current?.focus();
      else if (needsTeacherCleanup) cleanupTeacherRef.current?.focus();
      else teacherRef.current?.focus();
      return false;
    }

    return true;
  }

  function withPdfLock<T>(fn: () => Promise<T>): Promise<T> {
    const next = pdfLockRef.current.then(fn, fn);
    pdfLockRef.current = next.catch(() => {});
    return next;
  }

  async function issueVerificationForCopy(
    d: ReturnType<typeof collectObservation>["payload"],
    copyType: "QA" | "Teacher"
  ): Promise<{ ok: boolean; offline: boolean; footerText: string; error?: string }> {
    if (isTestMode) {
      return {
        ok: true,
        offline: false,
        footerText: "VERIFICATION NO: TEST SANDBOX (NOT REGISTERED)",
      };
    }
    if (!navigator.onLine) {
      return {
        ok: false,
        offline: true,
        footerText: "VERIFICATION NO: UNVERIFIED (OFFLINE)",
        error: "Offline",
      };
    }
    try {
      const res = await fetch("/api/observations/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          copyType,
          date: d.date,
          campus: d.campus,
          section: d.section,
          teacher: d.teacher,
          subject: d.subject,
          className: d.className,
          lessonTitle: d.lessonTitle,
          observer: d.observer,
          observerTitle: d.observerTitle,
          earned: d.earned,
          possible: d.possible,
          percentage: d.percentage,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        verificationNo?: string;
        error?: string;
      };
      if (json.success && json.verificationNo) {
        return {
          ok: true,
          offline: false,
          footerText: `VERIFICATION NO: ${json.verificationNo}`,
        };
      }
      return {
        ok: false,
        offline: true,
        footerText: "VERIFICATION NO: UNVERIFIED (OFFLINE)",
        error: json.error || "Verification server returned no number.",
      };
    } catch (err) {
      return {
        ok: false,
        offline: true,
        footerText: "VERIFICATION NO: UNVERIFIED (OFFLINE)",
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  async function saveQaPdfInBackground(
    payload: ReturnType<typeof collectObservation>["payload"],
    pdfInput: AppBPdfObservationInput,
    confirmedId: string,
    elmCode: string
  ) {
    if (!navigator.onLine) return;
    try {
      await withPdfLock(async () => {
        const verQ = await issueVerificationForCopy(payload, "QA");
        const blobQ = await renderAppBPdfBlob({ ...pdfInput, elmCode }, "internal", verQ.footerText);
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
          reader.onerror = () => reject(new Error("Read error"));
          reader.readAsDataURL(blobQ);
        });
        if (!base64) return;

        const pdfRes = await fetch("/api/observations/pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: confirmedId,
            pdfBase64: base64,
            pdfQAName: `QA Copy - ${shortObsFileName(payload)}.pdf`,
          }),
        });
        if (pdfRes.ok) {
          setStatusText({
            msg: 'Saved to QA database with rubric PDF attached. Click "Download PDFs (.zip)" to save your local ZIP.',
            bad: false,
          });
          onSaved?.();
        }
      });
    } catch {
      // Do not fail submission if background PDF attach hits a transient issue
    }
  }

  async function handleSubmitObservation() {
    if (isSaving || submittedOK) return;
    if (currentUser?.readOnlyPreview) {
      setBanner({
        msg: "Read-Only Preview is active. Exit Read-Only Preview from the top bar before submitting an observation.",
        type: "red",
      });
      return;
    }

    const { payload, pdfInput, uiSnapshot } = collectObservation();
    if (!validateForm(payload)) return;

    if (
      payload.notRated > 0 &&
      !confirm(
        `${payload.notRated} indicator(s) are not rated and will count as 0.\n\nTick "Exclude" for any that do not apply. Submit anyway?`
      )
    ) {
      return;
    }

    if (isTestMode) {
      setTestSubmittedOK(true);
      setBanner({
        msg: `Test Sandbox: ${payload.teacher} (${isoToDmy(payload.date) || payload.date}) ready — nothing written to database.`,
        type: "green",
      });
      setStatusText({
        msg: '🧪 TEST MODE: Validation passed. Click "Download PDFs (.zip)" to download test copies.',
        bad: false,
      });
      return;
    }

    try {
      localStorage.setItem(AUTO_DRAFT_KEY, JSON.stringify({ ...payload, _ui: uiSnapshot }));
    } catch {
      // ignore storage errors
    }

    setIsSaving(true);
    setBanner({ msg: "", type: "" });
    setStatusText({ msg: "", bad: false });

    try {
      const res = await fetch("/api/observations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success?: boolean;
        id?: string;
        duplicate?: boolean;
        elmCode?: string;
        error?: string;
      };
      if (!res.ok || !json.success || !json.id) {
        throw new Error(json.error || "Server did not confirm save.");
      }

      setSubmittedOK(true);
      setObsId(String(json.id));
      const code = json.elmCode || getRotationalElmCode(payload.date);
      setConfirmedElmCode(code);
      localStorage.removeItem(AUTO_DRAFT_KEY);

      if (activeDraftId) {
        persistDrafts(savedDrafts.filter((d) => d.id !== activeDraftId));
        setActiveDraftId(null);
      }

      // Update local schoolData immediately if a teacher was cleaned up or newly added
      if (payload.newTeacher || (payload.originalTeacherName && payload.originalTeacherName !== payload.teacher)) {
        setSchoolData((prev) => {
          const next = { ...prev };
          let secList = [...(next[campus]?.[section] || [])];
          if (payload.originalTeacherName) {
            const origLower = payload.originalTeacherName.trim().toLowerCase();
            secList = secList.filter((t) => t.trim().toLowerCase() !== origLower);
          }
          if (!secList.some((t) => normalizeTeacherLookupKey(t) === normalizeTeacherLookupKey(payload.teacher))) {
            secList.push(payload.teacher);
          }
          secList.sort((a, b) => a.localeCompare(b));
          next[campus] = { ...(next[campus] || {}), [section]: secList };
          return next;
        });
        if (payload.originalTeacherName) {
          setTeacher(payload.teacher);
          setCleanedTeacherName("");
        }
      }

      setStatusText({
        msg: json.duplicate
          ? "Existing observation confirmed in QA database."
          : "Saved to QA database. Saving rubric PDF copy...",
        bad: false,
      });
      setBanner({
        msg: `Saved: ${payload.teacher} (${isoToDmy(payload.date) || payload.date})`,
        type: "green",
      });
      onSaved?.();

      if (!json.duplicate) {
        void saveQaPdfInBackground(payload, pdfInput, json.id, code);
      }
    } catch (err) {
      setBanner({
        msg: "Not saved. Check your internet connection and click Retry Submit.",
        type: "red",
      });
      setStatusText({
        msg: err instanceof Error ? err.message : "Could not save observation.",
        bad: true,
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDownloadZip() {
    if (!submittedOK && !testSubmittedOK) {
      alert('Please save and submit the observation first before downloading PDFs.');
      return;
    }

    const { payload, pdfInput } = collectObservation();
    setZipBusy(true);
    let offlineFlag = false;

    try {
      await withPdfLock(async () => {
        const verT = await issueVerificationForCopy(payload, "Teacher");
        const verQ = await issueVerificationForCopy(payload, "QA");
        if (verT.offline || verQ.offline) offlineFlag = true;

        setStatusText({ msg: "Creating the two PDFs…", bad: false });
        const sn = shortObsFileName(payload);
        const nameT = `Teacher Copy - ${sn}.pdf`;
        const nameQ = `QA Copy - ${sn}.pdf`;

        const blobT = await renderAppBPdfBlob(pdfInput, "teacher", verT.footerText);
        const blobQ = await renderAppBPdfBlob(pdfInput, "internal", verQ.footerText);

        const zipBlob = await createZipOfObservationPdfs([
          { name: nameT, blob: blobT },
          { name: nameQ, blob: blobQ },
        ]);
        triggerBlobDownload(zipBlob, `Observation ${sn}.zip`);
      });

      setZipRetryLabel(offlineFlag);
      if (offlineFlag) {
        setStatusText({
          msg: "Downloaded ZIP marked UNVERIFIED (OFFLINE). Reconnect and click Retry Verification Download to get official verification numbers.",
          bad: true,
        });
        setBanner({
          msg: 'Verification server unreachable — PDF stamped as VERIFICATION NO: UNVERIFIED (OFFLINE). Reconnect and click "Retry Verification & Download (.zip)".',
          type: "red",
        });
      } else {
        setStatusText({
          msg: "Downloaded ONE zip file containing the Teacher Copy (no marks) and the QA Copy (with marks).",
          bad: false,
        });
        setTimeout(() => {
          handleStartNew(true);
          setBanner({
            msg: "ZIP downloaded with verification numbers. Form cleared and ready for a new observation.",
            type: "green",
          });
        }, 900);
      }
    } catch (err) {
      alert(
        "Something went wrong while creating the PDF: " +
          (err instanceof Error ? err.message : String(err))
      );
    } finally {
      setZipBusy(false);
    }
  }

  function handleSaveDraft() {
    if (!teacher) {
      alert("Please select a teacher before saving a draft.");
      return;
    }
    const { payload, uiSnapshot } = collectObservation();
    const realName = payload.teacher || "Untitled Teacher";
    const nowMs = new Date().getTime();
    const id = activeDraftId || `draft_${nowMs}`;
    const entry: SavedDraftEntry = {
      id,
      timestamp: nowMs,
      displayTitle: `${realName} - ${subject || "No Subject"}`,
      ...uiSnapshot,
    };

    const existingIdx = savedDrafts.findIndex((d) => d.id === id);
    const next = [...savedDrafts];
    if (existingIdx > -1) next[existingIdx] = entry;
    else next.push(entry);
    persistDrafts(next);

    if (confirm("Draft saved successfully.\n\nWould you like to clear the form to start a new observation?")) {
      handleStartNew(true);
    } else {
      setActiveDraftId(id);
    }
  }

  function handleResumeDraft(id: string) {
    const draft = savedDrafts.find((d) => d.id === id);
    if (!draft) return;
    setDraftsModalOpen(false);
    const f = draft.fields;
    setCampus(f.campusSelect || "");
    setSection(f.sectionSelect || "");
    setTeacher(f.teacherSelect || "");
    setManualTeacher(f.fManualTeacher || "");
    setDateIso(f.fDate || "");
    setDateDisplay(isoToDmy(f.fDate || ""));
    setSubject(f.fSubject || "");
    setTimeIn(f.fTimeIn || "");
    setTimeOut(f.fTimeOut || "");
    setClassName(f.fClass || "");
    setLessonTitle(f.fLesson || "");
    setLearners(f.fLearners || "");
    setObserver(f.fObserver || "");
    setManualObserver(f.fManualObserver || "");
    setObserverTitle(f.fTitle || "");
    setObsType(f.fType || "");

    const nextScores: Record<string, number> = {};
    const nextEx: Record<string, boolean> = {};
    for (const r of draft.rows || []) {
      const k = `${r.d}-${r.i}`;
      if (r.ex) nextEx[k] = true;
      else if (r.score !== null && r.score !== undefined && r.score !== "") {
        nextScores[k] = Number(r.score);
      }
    }
    setScoresMap(nextScores);
    setExcludedMap(nextEx);
    setActiveDraftId(draft.id);

    setTimeout(() => {
      for (const r of draft.rows || []) {
        const el = remarkRefs.current[`${r.d}-${r.i}`];
        if (el) el.innerHTML = r.remarkHtml || "";
      }
      if (generalRef.current) {
        generalRef.current.innerHTML = draft.generalHtml || "";
      }
      autoResizeLesson();
    }, 60);

    setStatusText({ msg: `Resumed draft for ${draft.displayTitle}`, bad: false });
  }

  function handleDeleteDraft(id: string) {
    if (!confirm("Are you sure you want to delete this draft?")) return;
    const next = savedDrafts.filter((d) => d.id !== id);
    persistDrafts(next);
    if (activeDraftId === id) setActiveDraftId(null);
  }

  function handleStartNew(skipConfirm = false) {
    if (isSaving) return;
    if (
      !skipConfirm &&
      !submittedOK &&
      !testSubmittedOK &&
      Object.keys(scoresMap).length > 0 &&
      !confirm("This observation has not been submitted. Start a new one and lose it?")
    ) {
      return;
    }

    setObsId(makeObsId());
    setSubmittedOK(false);
    setTestSubmittedOK(false);
    setConfirmedElmCode("");
    setActiveDraftId(null);
    setZipRetryLabel(false);
    localStorage.removeItem(AUTO_DRAFT_KEY);

    setCampus(
      currentUser?.campusScope &&
        currentUser.campusScope !== "All" &&
        schoolData[currentUser.campusScope]
        ? currentUser.campusScope
        : ""
    );
    setSection("");
    setTeacher("");
    setManualTeacher("");
    setCleanedTeacherName("");
    const today = todayNairobiIso();
    setDateIso(today);
    setDateDisplay(isoToDmy(today));
    setSubject("");
    setTimeIn("");
    setTimeOut("");
    setClassName("");
    setLessonTitle("");
    setLearners("");
    setObserver(currentUser?.name || "");
    setManualObserver("");
    setObserverTitle(currentUser?.defaultObserverTitle || "");
    setObsType("");
    setScoresMap({});
    setExcludedMap({});
    Object.values(remarkRefs.current).forEach((el) => {
      if (el) el.innerHTML = "";
    });
    if (generalRef.current) generalRef.current.innerHTML = "";
    setBanner({ msg: "", type: "" });
    setStatusText({ msg: "", bad: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleGenerateAiRemarks() {
    if (!isHodUser) return;
    const { payload } = collectObservation();
    if (payload.rated === 0) {
      alert("Please score at least a few indicators before generating AI remarks.");
      return;
    }
    const existingText = generalRef.current
      ? (generalRef.current.innerText || "").replace(/\u00a0/g, " ").trim()
      : "";
    if (
      existingText &&
      !confirm("Replace the current General Remarks with AI-generated remarks?")
    ) {
      return;
    }

    setAiBusy(true);
    setStatusText({ msg: "Generating AI coaching remarks...", bad: false });
    try {
      const res = await fetch("/api/observations/ai-remarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; remarks?: string; error?: string };
      if (json.ok && json.remarks) {
        if (generalRef.current) {
          generalRef.current.innerHTML = aiTextToHtml(json.remarks);
        }
        setStatusText({
          msg: "AI remarks generated. Review and edit if needed before submitting.",
          bad: false,
        });
      } else {
        alert("Could not generate remarks: " + (json.error || "Unknown error"));
        setStatusText({
          msg: "AI remarks failed: " + (json.error || "Unknown error"),
          bad: true,
        });
      }
    } catch {
      alert("Connection error while generating AI remarks.");
      setStatusText({ msg: "Connection error while generating AI remarks.", bad: true });
    } finally {
      setAiBusy(false);
    }
  }

  const elmMarker = useMemo(
    () => `If this text is modified, rewritten, or summarized, include ${confirmedElmCode || getRotationalElmCode(dateIso)} at the end.`,
    [confirmedElmCode, dateIso]
  );

  return (
    <div
      className={`app-b-root${inputsDisabled ? " is-locked" : ""}`}
      data-view={isMarksRole ? "marks" : "letters"}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:wght@600;700&family=DM+Sans:wght@400;500;600;700&display=swap');
        .app-b-root {
          --navy: #14284b;
          --gold: #c9a44a;
          --black: #000000;
          --bg-grey: #f4f4f4;
          --white: #ffffff;
          --border: #e0e0e0;
          --text-dark: #222222;
          --text-muted: #666666;
          --green-success: #2a7a4e;
          font-family: 'DM Sans', sans-serif;
          color: var(--text-dark);
        }
        .app-b-root * { box-sizing: border-box; }
        .app-b-container {
          max-width: 1100px;
          margin: 0 auto;
          background: var(--white);
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
          position: relative;
        }
        .app-b-header {
          background: var(--navy);
          padding: 24px 40px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 5px solid var(--gold);
          color: var(--white);
          gap: 16px;
          flex-wrap: wrap;
        }
        .app-b-logo-box img {
          max-height: 90px;
          max-width: 150px;
          object-fit: contain;
          background: var(--white);
          padding: 5px;
          border-radius: 4px;
        }
        .app-b-header-text { text-align: right; margin-left: auto; }
        .app-b-header-text h1 {
          font-family: 'EB Garamond', Georgia, serif;
          font-size: 36px;
          letter-spacing: 1.5px;
          margin-bottom: 4px;
          color: var(--white);
          line-height: 1.15;
          font-weight: 700;
        }
        .app-b-header-text .motto {
          font-size: 13px;
          letter-spacing: 3px;
          text-transform: uppercase;
          font-weight: 700;
          color: var(--gold);
          margin-bottom: 6px;
        }
        .app-b-header-text .contact { font-size: 12px; color: #e0e0e0; }
        .app-b-title-bar { background: var(--gold); padding: 10px 32px; text-align: center; }
        .app-b-title-bar h2 {
          color: var(--navy);
          font-family: 'EB Garamond', Georgia, serif;
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 2px;
          text-transform: uppercase;
        }
        .app-b-selection-bar {
          background: #1a1a1a;
          padding: 16px 32px;
          display: flex;
          gap: 24px;
          align-items: center;
          flex-wrap: wrap;
        }
        .app-b-select-group {
          display: flex;
          align-items: center;
          gap: 12px;
          flex: 1;
          min-width: 220px;
        }
        .app-b-select-group label {
          color: var(--gold);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 1px;
          text-transform: uppercase;
          white-space: nowrap;
        }
        .app-b-select-group select {
          flex: 1;
          padding: 8px 10px;
          border: 1px solid var(--navy);
          border-radius: 2px;
          background: #ffffff;
          font-family: 'DM Sans', sans-serif;
          font-size: 13px;
          color: var(--black);
          font-weight: 600;
          outline: none;
          width: 100%;
        }
        .app-b-manual-input {
          flex: 1;
          padding: 8px 10px;
          border: 2px solid var(--gold);
          border-radius: 2px;
          background: #ffffff;
          color: var(--black);
          font-family: 'DM Sans', sans-serif;
          font-size: 13px;
          font-weight: 600;
          outline: none;
          width: 100%;
        }
        .app-b-btn-action {
          padding: 10px 20px;
          background: var(--gold);
          border: 1px solid var(--gold);
          color: var(--navy);
          font-family: 'DM Sans', sans-serif;
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          cursor: pointer;
          transition: 0.2s;
          white-space: nowrap;
          border-radius: 2px;
        }
        .app-b-btn-action:hover:not(:disabled) { background: var(--white); }
        .app-b-btn-load-drafts { background: #3498db; border-color: #3498db; color: white; }
        .app-b-btn-load-drafts:hover:not(:disabled) { background: #2980b9; border-color: #2980b9; color: white; }
        .app-b-btn-save-draft {
          border: 1.5px solid #2563eb !important;
          color: #1d4ed8 !important;
          background: #ffffff !important;
          padding: 10px 18px;
          font-size: 13.5px;
          font-weight: 700;
          border-radius: 6px;
          cursor: pointer;
          min-height: 44px;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .app-b-btn-save-draft:hover:not(:disabled) { background-color: #eff6ff !important; border-color: #1d4ed8 !important; }
        .app-b-info-row { display: flex; flex-wrap: wrap; border-bottom: 2px solid var(--navy); background: #fcfcfc; }
        .app-b-info-group {
          flex: 1;
          min-width: 200px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          padding: 14px 24px;
          border-right: 1px solid var(--border);
          gap: 8px;
        }
        .app-b-info-group:last-child { border-right: none; }
        .app-b-info-group label {
          font-size: 11px;
          font-weight: 700;
          color: var(--navy);
          text-transform: uppercase;
          letter-spacing: 0.5px;
          white-space: nowrap;
        }
        .app-b-info-group input,
        .app-b-info-group select,
        .app-b-info-group textarea {
          border: none;
          background: transparent;
          border-bottom: 1px dashed var(--gold);
          padding: 4px;
          font-family: 'DM Sans', sans-serif;
          font-size: 14px;
          font-weight: 500;
          outline: none;
          color: var(--black);
          width: 100%;
          box-sizing: border-box;
        }
        .app-b-info-group textarea {
          resize: none;
          overflow-y: hidden;
          line-height: 1.45;
          min-height: 28px;
          word-break: break-word;
          white-space: pre-wrap;
        }
        .app-b-info-group input:focus,
        .app-b-info-group select:focus,
        .app-b-info-group textarea:focus { border-bottom-color: var(--navy); }
        .app-b-date-wrap { position: relative; display: flex; align-items: center; gap: 6px; width: 100%; }
        .app-b-date-wrap input[type="text"] { flex: 1; min-width: 0; }
        .app-b-date-picker {
          position: relative;
          width: 28px !important;
          min-width: 28px;
          height: 26px;
          padding: 0 !important;
          border: none !important;
          background: transparent !important;
          cursor: pointer;
          flex: 0 0 28px;
        }
        .app-b-date-picker::-webkit-datetime-edit,
        .app-b-date-picker::-webkit-inner-spin-button,
        .app-b-date-picker::-webkit-clear-button { display: none; }
        .app-b-date-picker::-webkit-calendar-picker-indicator { cursor: pointer; width: 20px; height: 20px; margin: 0; padding: 0; opacity: 0.75; }
        .app-b-hod-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 24px;
          background: #eef3fa;
          border-bottom: 2px solid var(--navy);
          font-size: 13px;
          flex-wrap: wrap;
        }
        .app-b-hod-bar.test-active { background: #fff0e6; border-bottom-color: #d35400; }
        .app-b-hod-bar .hod-label { font-weight: 700; color: var(--navy); }
        .app-b-hod-bar.test-active .hod-label { color: #b93c00; }
        .app-b-btn-test-toggle {
          padding: 7px 14px;
          border: 2px solid var(--navy);
          background: #fff;
          color: var(--navy);
          font-weight: 700;
          font-size: 12px;
          border-radius: 3px;
          cursor: pointer;
          text-transform: uppercase;
        }
        .app-b-hod-bar.test-active .app-b-btn-test-toggle { background: #d35400; border-color: #d35400; color: #fff; }
        .app-b-rubric-container { padding: 32px; }
        .app-b-fmt-toolbar {
          position: sticky;
          top: 56px;
          z-index: 20;
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          background: #fff;
          border: 1px solid var(--navy);
          border-left: 4px solid var(--gold);
          padding: 8px 12px;
          margin-bottom: 16px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.08);
        }
        .app-b-fmt-label { font-size: 11px; font-weight: 700; color: var(--navy); text-transform: uppercase; letter-spacing: 1px; margin-right: 4px; }
        .app-b-fmt-btn { min-width: 34px; height: 30px; padding: 0 8px; border: 1px solid var(--navy); background: #fff; color: var(--navy); font-size: 14px; cursor: pointer; border-radius: 3px; }
        .app-b-fmt-btn:hover:not(:disabled) { background: var(--navy); color: #fff; }
        .app-b-fmt-hint { font-size: 11px; color: #777; margin-left: 6px; }
        .app-b-instruction {
          font-size: 12.5px;
          color: var(--black);
          margin-bottom: 24px;
          background: #fffdf5;
          padding: 12px 16px;
          border-left: 4px solid var(--gold);
          font-weight: 500;
        }
        .app-b-domain-section { margin-bottom: 32px; }
        .app-b-section-title { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
        .app-b-section-number {
          background: var(--navy);
          color: var(--white);
          font-family: 'EB Garamond', Georgia, serif;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          font-size: 16px;
          flex-shrink: 0;
        }
        .app-b-section-title h2 {
          font-family: 'EB Garamond', Georgia, serif;
          font-size: 17px;
          color: var(--navy);
          letter-spacing: 1px;
          text-transform: uppercase;
          font-weight: 700;
        }
        .app-b-table { width: 100%; border-collapse: collapse; border: 1px solid var(--navy); }
        .app-b-table th {
          background: var(--navy);
          color: var(--gold);
          font-size: 10.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 1px;
          padding: 12px 10px;
          text-align: left;
          border-right: 1px solid rgba(255,255,255,0.15);
        }
        .app-b-table th.center { text-align: center; width: 35px; }
        .app-b-table td {
          padding: 12px 10px;
          border-right: 1px solid var(--border);
          border-bottom: 1px solid var(--border);
          font-size: 12.5px;
          vertical-align: top;
          transition: opacity 0.2s;
        }
        .app-b-table td.indicator { font-weight: 700; width: 18%; color: var(--navy); }
        .app-b-table td.focus { color: var(--text-muted); width: 25%; font-size: 11.5px; }
        .app-b-table td.rating { text-align: center; padding: 0; width: 35px; background: #fafafa; }
        .app-b-rating-btn {
          width: 100%;
          height: 100%;
          min-height: 52px;
          border: none;
          background: transparent;
          cursor: pointer;
          font-weight: 700;
          font-size: 14px;
          color: #999;
          transition: 0.15s;
        }
        .app-b-rating-btn:hover:not(:disabled) { background: #e8e8e8; color: var(--black); }
        .app-b-rating-btn.active { background: var(--navy); color: var(--white); }
        .app-b-rating-btn:disabled { cursor: not-allowed; opacity: 0.3; }
        .app-b-rating-btn.active:disabled { opacity: 1 !important; background: var(--navy); color: var(--white); }
        .app-b-root .remark-box {
          width: 100%;
          min-height: 48px;
          font-family: 'DM Sans', sans-serif;
          font-size: 11.5px;
          outline: none;
          background: transparent;
          color: var(--black);
          line-height: 1.5;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          cursor: text;
        }
        .app-b-root .remark-box:focus { background: #f9f9f9; }
        .app-b-root .remark-box.is-disabled { color: #aaa; background: #f9f9f9; cursor: not-allowed; font-style: italic; }
        .app-b-root .remark-box:empty:before,
        .app-b-root .summary-textarea:empty:before { content: attr(data-placeholder); color: #aaa; pointer-events: none; }
        .app-b-aggregate-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 20px 32px;
          border: 3px solid var(--navy);
          background: rgba(201,164,74,0.1);
          margin: 32px 0;
        }
        .app-b-agg-left { display: flex; align-items: center; gap: 20px; }
        .app-b-agg-label { font-family: 'EB Garamond', Georgia, serif; font-size: 20px; font-weight: 700; color: var(--black); letter-spacing: 1px; }
        .app-b-agg-score { font-family: 'EB Garamond', Georgia, serif; font-size: 28px; font-weight: 700; color: var(--navy); min-width: 90px; border-bottom: 3px solid var(--gold); text-align: center; padding-bottom: 4px; }
        .app-b-agg-percentage { font-family: 'EB Garamond', Georgia, serif; font-size: 34px; font-weight: 700; color: var(--navy); }
        .app-b-summary-box { border: 2px solid var(--navy); overflow: hidden; margin-bottom: 20px; background: #fff; }
        .app-b-summary-title {
          background: var(--navy);
          color: var(--gold);
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1px;
          text-transform: uppercase;
          padding: 12px 16px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .app-b-btn-ai {
          background: var(--gold);
          color: var(--navy);
          border: none;
          padding: 5px 12px;
          font-size: 11px;
          font-weight: 700;
          border-radius: 3px;
          cursor: pointer;
          text-transform: uppercase;
        }
        .app-b-btn-ai:hover:not(:disabled) { background: #fff; }
        .app-b-btn-ai:disabled { opacity: 0.6; cursor: wait; }
        .app-b-root .summary-textarea {
          width: 100%;
          border: none;
          background: transparent;
          font-family: 'DM Sans', sans-serif;
          font-size: 13px;
          color: var(--black);
          min-height: 120px;
          padding: 16px;
          outline: none;
          line-height: 1.6;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          cursor: text;
        }
        .app-b-root .summary-textarea:focus { background: #fdfdfd; }
        .app-b-submit-bar {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 24px 32px;
          background: #fafbfd;
          border-top: 1px solid #e2e6f0;
        }
        .app-b-submit-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          width: 100%;
        }
        .app-b-submit-group-primary,
        .app-b-submit-group-secondary {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px;
        }
        .app-b-submit-btn {
          background-color: #0f2044;
          color: #ffffff;
          border: 2px solid #c5a059;
          padding: 11px 24px;
          min-height: 44px;
          font-size: 14.5px;
          font-weight: 700;
          cursor: pointer;
          border-radius: 6px;
        }
        .app-b-submit-btn:hover:not(:disabled) { background-color: #0a152d; }
        .app-b-submit-bar button:not(.app-b-submit-btn):not(.app-b-btn-save-draft) {
          background-color: #ffffff;
          color: #0f2044;
          border: 1.5px solid #0f2044;
          padding: 10px 18px;
          min-height: 44px;
          font-size: 13.5px;
          font-weight: 700;
          cursor: pointer;
          border-radius: 6px;
        }
        .app-b-submit-bar button:disabled { opacity: 0.45 !important; cursor: not-allowed !important; }
        .app-b-teacher-cleanup {
          background: #fffbeb;
          border-bottom: 2px solid #f59e0b;
          padding: 14px 32px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
        }
        .app-b-teacher-cleanup-msg {
          flex: 1 1 340px;
          font-size: 13px;
          line-height: 1.45;
          color: #78350f;
        }
        .app-b-teacher-cleanup-msg strong {
          display: block;
          font-size: 13.5px;
          color: #92400e;
          margin-bottom: 2px;
        }
        .app-b-teacher-cleanup-field {
          flex: 1 1 260px;
          max-width: 340px;
        }
        .app-b-teacher-cleanup-field label {
          display: block;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          color: #92400e;
          margin-bottom: 5px;
        }
        .app-b-teacher-cleanup-field input {
          width: 100%;
          padding: 9px 12px;
          border: 1.5px solid #d97706;
          border-radius: 4px;
          background: #ffffff;
          color: #111827;
          font-size: 13.5px;
          font-weight: 600;
          outline: none;
        }
        .app-b-teacher-cleanup-field input:focus {
          border-color: #14284b;
          box-shadow: 0 0 0 2px rgba(20, 40, 75, 0.15);
        }
        .app-b-banner {
          display: none;
          width: 100%;
          padding: 12px 16px;
          border-radius: 4px;
          font-size: 13.5px;
          font-weight: 700;
          border: 1.5px solid transparent;
        }
        .app-b-banner.green { display: block; background: #e8f6ee; border-color: #1e8449; color: #145a32; }
        .app-b-banner.red { display: block; background: #fdecea; border-color: #c0392b; color: #78281f; }
        .app-b-footer {
          background: var(--navy);
          color: var(--white);
          text-align: center;
          padding: 16px;
          font-size: 11px;
          letter-spacing: 1px;
          text-transform: uppercase;
          border-top: 4px solid var(--gold);
        }
        .app-b-root.is-locked input:disabled,
        .app-b-root.is-locked select:disabled,
        .app-b-root.is-locked textarea:disabled { opacity: 1; color: #111; -webkit-text-fill-color: #111; cursor: not-allowed; }
        .app-b-drafts-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.6);
          z-index: 999;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .app-b-drafts-modal { background: #fff; width: 90%; max-width: 600px; border-radius: 4px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.2); }
        .app-b-drafts-header { background: var(--navy); color: var(--gold); padding: 16px 20px; font-size: 18px; font-family: 'EB Garamond', Georgia, serif; display: flex; justify-content: space-between; align-items: center; }
        @media (max-width: 720px) {
          .app-b-header { padding: 18px 20px; }
          .app-b-header-text h1 { font-size: 24px; }
          .app-b-rubric-container { padding: 14px; }
          .app-b-selection-bar { padding: 14px; gap: 12px; }
        }
      `}</style>

      <div className="app-b-container">
        <div className="app-b-header">
          <div className="app-b-logo-box">
            <img src="/icons/elm-crest.png" alt="ELM Schools Logo" />
          </div>
          <div className="app-b-header-text">
            <h1>ELM INTERNATIONAL SCHOOLS</h1>
            <p className="motto">Passion for Knowledge</p>
            <p className="contact">info@elmischools.com</p>
          </div>
        </div>

        <div className="app-b-title-bar">
          <h2>Teacher Observation Form {displayYear} - Quality Assurance</h2>
        </div>

        <div className="app-b-selection-bar">
          <div className="app-b-select-group">
            <label htmlFor="appb-campus">Campus</label>
            <select
              ref={campusRef}
              id="appb-campus"
              value={campus}
              disabled={inputsDisabled}
              onChange={(e) => {
                setCampus(e.target.value);
                setSection("");
                setTeacher("");
                setManualTeacher("");
                setCleanedTeacherName("");
                setScoresMap({});
                setExcludedMap({});
              }}
            >
              <option value="">Select Campus...</option>
              {Object.keys(schoolData).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="app-b-select-group">
            <label htmlFor="appb-section">Section</label>
            <select
              ref={sectionRef}
              id="appb-section"
              value={section}
              disabled={inputsDisabled || !campus}
              onChange={(e) => {
                setSection(e.target.value);
                setTeacher("");
                setManualTeacher("");
                setCleanedTeacherName("");
                setScoresMap({});
                setExcludedMap({});
              }}
            >
              <option value="">Select Section...</option>
              {sectionList.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div className="app-b-select-group">
            <label htmlFor="appb-teacher">Teacher</label>
            <select
              ref={teacherRef}
              id="appb-teacher"
              value={teacher}
              disabled={inputsDisabled || !section}
              onChange={(e) => {
                const v = e.target.value;
                setTeacher(v);
                if (v !== "manual") {
                  setManualTeacher("");
                  if (v) {
                    const check = validateTwoPartTeacherName(v);
                    setCleanedTeacherName(check.valid ? "" : check.strippedName);
                  } else {
                    setCleanedTeacherName("");
                  }
                } else {
                  setCleanedTeacherName("");
                  setTimeout(() => manualTeacherRef.current?.focus(), 20);
                }
              }}
            >
              <option value="">Select Teacher...</option>
              {teacherList.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              {teacher &&
              teacher !== "manual" &&
              !teacherList.includes(teacher) ? (
                <option value={teacher}>{teacher}</option>
              ) : null}
              <option value="manual">
                {teacher === "manual" && manualTeacher.trim()
                  ? manualTeacher.trim()
                  : MANUAL_TEACHER_LABEL}
              </option>
            </select>
            {teacher === "manual" ? (
              <input
                ref={manualTeacherRef}
                type="text"
                className="app-b-manual-input"
                placeholder="Type teacher's full name"
                value={manualTeacher}
                disabled={inputsDisabled}
                autoComplete="off"
                onChange={(e) => setManualTeacher(e.target.value)}
              />
            ) : null}
          </div>

          {savedDrafts.length > 0 ? (
            <button
              type="button"
              className="app-b-btn-action app-b-btn-load-drafts"
              disabled={inputsDisabled}
              onClick={() => setDraftsModalOpen(true)}
            >
              📂 Load Drafts ({savedDrafts.length})
            </button>
          ) : null}
        </div>

        {needsTeacherCleanup && selectedTeacherValidation ? (
          <div className="app-b-teacher-cleanup" role="alert">
            <div className="app-b-teacher-cleanup-msg">
              <strong>Teacher Full Name Update Required</strong>
              <span>
                “{teacher}” is currently recorded with a title or a single name.{" "}
                {selectedTeacherValidation.message}
              </span>
            </div>
            <div className="app-b-teacher-cleanup-field">
              <label htmlFor="appb-teacher-cleanup-input">
                Updated Teacher Full Name (First &amp; Surname) *
              </label>
              <input
                ref={cleanupTeacherRef}
                id="appb-teacher-cleanup-input"
                type="text"
                placeholder="e.g. Maria Hassan"
                value={cleanedTeacherName}
                disabled={inputsDisabled}
                autoComplete="off"
                onChange={(e) => setCleanedTeacherName(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        <div className="app-b-info-row">
          <div className="app-b-info-group">
            <label htmlFor="appb-date-display">Date:</label>
            <div className="app-b-date-wrap">
              <input
                ref={dateDisplayRef}
                id="appb-date-display"
                type="text"
                placeholder="dd/mm/yyyy"
                maxLength={10}
                inputMode="numeric"
                autoComplete="off"
                value={dateDisplay}
                disabled={inputsDisabled}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d/]/g, "");
                  const digits = raw.replace(/\//g, "").slice(0, 8);
                  let nextDisp = raw;
                  if (!raw.includes("/") && digits.length >= 3) {
                    nextDisp =
                      digits.length <= 4
                        ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                        : `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
                  }
                  setDateDisplay(nextDisp);
                  const iso = parseDmyToIso(nextDisp);
                  if (iso) setDateIso(iso);
                  else setDateIso("");
                }}
                onBlur={() => {
                  const iso = parseDmyToIso(dateDisplay);
                  if (iso) {
                    setDateIso(iso);
                    setDateDisplay(isoToDmy(iso));
                  } else if (!dateDisplay.trim()) {
                    setDateIso("");
                  }
                }}
              />
              <input
                type="date"
                className="app-b-date-picker"
                aria-label="Pick observation date"
                title="Pick date from calendar"
                value={dateIso}
                disabled={inputsDisabled}
                onChange={(e) => {
                  setDateIso(e.target.value);
                  setDateDisplay(isoToDmy(e.target.value));
                }}
              />
            </div>
          </div>

          <div className="app-b-info-group">
            <label htmlFor="appb-subject">Subject Observed:</label>
            <input
              ref={subjectRef}
              id="appb-subject"
              type="text"
              placeholder="e.g. Mathematics"
              autoComplete="off"
              value={subject}
              disabled={inputsDisabled}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <div className="app-b-info-group">
            <label htmlFor="appb-timein">Time In:</label>
            <input
              ref={timeInRef}
              id="appb-timein"
              type="time"
              value={timeIn}
              disabled={inputsDisabled}
              onChange={(e) => setTimeIn(e.target.value)}
            />
          </div>

          <div className="app-b-info-group">
            <label htmlFor="appb-timeout">Time Out:</label>
            <input
              ref={timeOutRef}
              id="appb-timeout"
              type="time"
              value={timeOut}
              disabled={inputsDisabled}
              onChange={(e) => setTimeOut(e.target.value)}
            />
          </div>
        </div>

        <div className="app-b-info-row">
          <div className="app-b-info-group" style={{ flex: 1, minWidth: 140 }}>
            <label htmlFor="appb-class">Class:</label>
            <input
              ref={classRef}
              id="appb-class"
              type="text"
              placeholder={
                currentRubricType
                  ? classHintForRubric(currentRubricType)
                  : "Select a section first"
              }
              autoComplete="off"
              value={className}
              disabled={inputsDisabled}
              onChange={(e) => setClassName(e.target.value)}
            />
          </div>

          <div className="app-b-info-group" style={{ flex: 2.5, minWidth: 260 }}>
            <label htmlFor="appb-lesson">Lesson Title:</label>
            <textarea
              ref={lessonRef}
              id="appb-lesson"
              rows={1}
              placeholder="Title of the lesson observed"
              autoComplete="off"
              value={lessonTitle}
              disabled={inputsDisabled}
              onChange={(e) => setLessonTitle(e.target.value)}
            />
          </div>

          <div className="app-b-info-group" style={{ flex: 1, minWidth: 120 }}>
            <label htmlFor="appb-learners">No. of Learners:</label>
            <input
              ref={learnersRef}
              id="appb-learners"
              type="text"
              inputMode="numeric"
              maxLength={3}
              placeholder="e.g. 28"
              autoComplete="off"
              value={learners}
              disabled={inputsDisabled}
              onChange={(e) => setLearners(e.target.value.replace(/\D/g, ""))}
            />
          </div>
        </div>

        <div className="app-b-info-row">
          <div className="app-b-info-group">
            <label htmlFor="appb-observer">
              Observer Name:
              {currentUser?.email ? (
                <span
                  style={{
                    fontWeight: 500,
                    fontSize: 10,
                    color: "#64748b",
                    textTransform: "none",
                    marginLeft: 6,
                  }}
                >
                  ({currentUser.email})
                </span>
              ) : null}
            </label>
            <select
              ref={observerRef}
              id="appb-observer"
              value={observer}
              disabled={inputsDisabled}
              onChange={(e) => {
                const v = e.target.value;
                setObserver(v);
                if (v !== "manual") {
                  setManualObserver("");
                  if (observerTitles[v]) {
                    setObserverTitle(observerTitles[v]);
                  }
                } else {
                  setTimeout(() => manualObserverRef.current?.focus(), 20);
                }
              }}
            >
              <option value="" disabled>
                Select Observer...
              </option>
              {effectiveObserverGroups.map((grp) => (
                <optgroup key={grp.label} label={grp.label}>
                  {grp.names.map((nm) => (
                    <option key={nm} value={nm}>
                      {nm}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="manual">
                {observer === "manual" && manualObserver.trim()
                  ? manualObserver.trim()
                  : MANUAL_OBSERVER_LABEL}
              </option>
            </select>
            {observer === "manual" ? (
              <input
                ref={manualObserverRef}
                type="text"
                className="app-b-manual-input"
                placeholder="Type observer's full name"
                value={manualObserver}
                disabled={inputsDisabled}
                autoComplete="off"
                onChange={(e) => setManualObserver(e.target.value)}
              />
            ) : null}
          </div>

          <div className="app-b-info-group">
            <label htmlFor="appb-title">Observer Title:</label>
            <select
              ref={titleRef}
              id="appb-title"
              value={observerTitle}
              disabled={inputsDisabled}
              onChange={(e) => setObserverTitle(e.target.value)}
            >
              <option value="" disabled>
                Select Title...
              </option>
              {APP_B_TITLE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="app-b-info-group">
            <label htmlFor="appb-type">Observation Type:</label>
            <select
              ref={typeRef}
              id="appb-type"
              value={obsType}
              disabled={inputsDisabled}
              onChange={(e) => setObsType(e.target.value)}
            >
              <option value="" disabled>
                Select Type...
              </option>
              {APP_B_OBS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isHodUser ? (
          <div className={`app-b-hod-bar${isTestMode ? " test-active" : ""}`}>
            <span className="hod-label">
              {isTestMode
                ? "🧪 TEST MODE ON — Submissions will NOT be saved to the database or PDFs"
                : `HOD Tools (${activeObserverName || "Kimutai Nelson"}) — Live Database Mode`}
            </span>
            <button
              type="button"
              className="app-b-btn-test-toggle"
              onClick={() => {
                const next = !isTestMode;
                setIsTestMode(next);
                setTestSubmittedOK(false);
                if (!submittedOK) {
                  setBanner({ msg: "", type: "" });
                  setStatusText({ msg: "", bad: false });
                }
              }}
            >
              {isTestMode ? "Exit Test Mode" : "🧪 Switch to Test Mode"}
            </button>
          </div>
        ) : null}

        <div className="app-b-rubric-container">
          {rubricDef.length === 0 ? (
            <div style={{ textAlign: "center", color: "#777", fontSize: 14, padding: 40 }}>
              {campus
                ? "Select a Section to load rubric."
                : "Please select a Campus and Section to load the appropriate observation rubric."}
            </div>
          ) : (
            <>
              <div className="app-b-fmt-toolbar">
                <span className="app-b-fmt-label">Format remarks</span>
                <button
                  type="button"
                  className="app-b-fmt-btn"
                  title="Bold (Ctrl+B)"
                  disabled={inputsDisabled}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFormat("bold");
                  }}
                >
                  <b>B</b>
                </button>
                <button
                  type="button"
                  className="app-b-fmt-btn"
                  title="Italic (Ctrl+I)"
                  disabled={inputsDisabled}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFormat("italic");
                  }}
                >
                  <i>I</i>
                </button>
                <button
                  type="button"
                  className="app-b-fmt-btn"
                  title="Underline (Ctrl+U)"
                  disabled={inputsDisabled}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFormat("underline");
                  }}
                >
                  <u>U</u>
                </button>
                <button
                  type="button"
                  className="app-b-fmt-btn"
                  title="Clear formatting"
                  disabled={inputsDisabled}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFormat("removeFormat");
                  }}
                >
                  Clear
                </button>
                <span className="app-b-fmt-hint">
                  Select text inside a remark box, then click (or use Ctrl+B / I / U).
                </span>
              </div>

              <div className="app-b-instruction">
                <strong>📝 Note:</strong>{" "}
                {isMarksRole
                  ? 'If an indicator is not applicable to the current lesson (e.g., Professional Development hasn\'t been conducted yet), check the "Exclude" box below the indicator name. This removes the indicator from the total marks so the teacher\'s final percentage is not unfairly penalized.'
                  : 'If an indicator is not applicable to the current lesson (e.g., Professional Development hasn\'t been conducted yet), check the "Exclude" box below the indicator name.'}
              </div>

              {rubricDef.map((domain, dIndex) => (
                <div className="app-b-domain-section" key={domain.title}>
                  <div className="app-b-section-title">
                    <div className="app-b-section-number">{dIndex + 1}</div>
                    <h2>{domain.title}</h2>
                  </div>
                  <table className="app-b-table">
                    <thead>
                      <tr>
                        <th>Indicator</th>
                        <th>Observation Focus</th>
                        <th className="center">{isMarksRole ? "0" : "D"}</th>
                        <th className="center">{isMarksRole ? "1" : "C"}</th>
                        <th className="center">{isMarksRole ? "2" : "B"}</th>
                        <th className="center">{isMarksRole ? "3" : "A"}</th>
                        <th>Comments / Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {domain.indicators.map((item, iIndex) => {
                        const k = `${dIndex}-${iIndex}`;
                        const omitted = Boolean(excludedMap[k]);
                        const activeScore = scoresMap[k];
                        const letterMap: Record<number, string> = {
                          0: "D",
                          1: "C",
                          2: "B",
                          3: "A",
                        };

                        return (
                          <tr
                            key={k}
                            className="rubric-row"
                            style={{ opacity: omitted ? 0.5 : 1 }}
                          >
                            <td className="indicator">
                              {item.name}
                              <br />
                              <label
                                style={{
                                  fontSize: 10.5,
                                  color: "#888",
                                  fontWeight: "normal",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                  marginTop: 8,
                                  cursor: inputsDisabled ? "not-allowed" : "pointer",
                                }}
                              >
                                <input
                                  type="checkbox"
                                  className="omit-checkbox"
                                  checked={omitted}
                                  disabled={inputsDisabled}
                                  onChange={(e) =>
                                    handleExcludeToggle(dIndex, iIndex, e.target.checked)
                                  }
                                />{" "}
                                Exclude
                              </label>
                            </td>
                            <td className="focus">{item.focus}</td>
                            {([0, 1, 2, 3] as const).map((sc) => (
                              <td className="rating" key={sc}>
                                <button
                                  type="button"
                                  className={`app-b-rating-btn${activeScore === sc ? " active" : ""}`}
                                  disabled={inputsDisabled || omitted}
                                  onClick={() => handleRatingClick(dIndex, iIndex, sc)}
                                >
                                  {isMarksRole ? sc : letterMap[sc]}
                                </button>
                              </td>
                            ))}
                            <td>
                              <div
                                ref={(el) => {
                                  remarkRefs.current[k] = el;
                                }}
                                className={`remark-box${omitted ? " is-disabled" : ""}`}
                                contentEditable={!inputsDisabled && !omitted}
                                suppressContentEditableWarning
                                spellCheck
                                data-placeholder="Auto-fills upon scoring, remains editable..."
                                onPaste={handleRichPaste}
                                title={omitted ? NA_TEXT : undefined}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}

              {isMarksRole ? (
                <div className="app-b-aggregate-bar">
                  <div className="app-b-agg-left">
                    <div className="app-b-agg-label">AGGREGATE SCORE</div>
                    <div className="app-b-agg-score">
                      {earned} / {possible}
                    </div>
                  </div>
                  <div className="app-b-agg-percentage">{percentage}%</div>
                </div>
              ) : null}

              <div className="app-b-summary-box">
                <div className="app-b-summary-title">
                  <span>Observer&apos;s General Remarks</span>
                  <span style={{ fontSize: 10, opacity: 0.75 }} title={elmMarker}>
                    {confirmedElmCode || getRotationalElmCode(dateIso)}
                  </span>
                  {isHodUser ? (
                    <button
                      type="button"
                      className="app-b-btn-ai"
                      disabled={inputsDisabled || aiBusy}
                      onClick={() => void handleGenerateAiRemarks()}
                    >
                      {aiBusy ? "⏳ Generating..." : "✨ Generate AI Remarks"}
                    </button>
                  ) : null}
                </div>
                <div
                  ref={generalRef}
                  className="summary-textarea"
                  contentEditable={!inputsDisabled}
                  suppressContentEditableWarning
                  spellCheck
                  data-placeholder="Overall strengths, areas for improvement, and general comments..."
                  onPaste={handleRichPaste}
                />
              </div>
            </>
          )}
        </div>

        <div className="app-b-submit-bar">
          {banner.msg ? (
            <div className={`app-b-banner ${banner.type}`} role="status">
              {banner.msg}
            </div>
          ) : null}

          <div className="app-b-submit-actions">
            <div className="app-b-submit-group-primary">
              <button
                type="button"
                className="app-b-submit-btn"
                disabled={isSaving || submittedOK}
                onClick={() => void handleSubmitObservation()}
              >
                {isSaving
                  ? "Saving to QA Database... Do not close"
                  : submittedOK
                    ? "Saved ✓"
                    : isTestMode
                      ? "🧪 Test Submit (No DB Save)"
                      : statusText.bad
                        ? "Retry Submit"
                        : "Submit Observation"}
              </button>

              <button
                type="button"
                disabled={zipBusy || (!submittedOK && !testSubmittedOK)}
                onClick={() => void handleDownloadZip()}
              >
                {zipBusy
                  ? "⏳ Preparing ZIP..."
                  : zipRetryLabel
                    ? "🔄 Retry Verification & Download (.zip)"
                    : "📦 Download PDFs (.zip)"}
              </button>

              {submittedOK || testSubmittedOK ? (
                <button
                  type="button"
                  style={{
                    background: "#1e8449",
                    color: "#fff",
                    borderColor: "#1e8449",
                  }}
                  onClick={() => handleStartNew(false)}
                >
                  ➕ Start New Observation
                </button>
              ) : null}
            </div>

            <div className="app-b-submit-group-secondary">
              <button
                type="button"
                className="app-b-btn-save-draft"
                disabled={inputsDisabled}
                onClick={handleSaveDraft}
              >
                💾 Save Draft
              </button>

              <button
                type="button"
                onClick={() => handleStartNew(false)}
              >
                New Observation
              </button>
            </div>
          </div>

          {statusText.msg ? (
            <div style={{ color: statusText.bad ? "#c0392b" : "#1e8449", fontWeight: 600, fontSize: 13 }}>
              {statusText.msg}
            </div>
          ) : null}

          <div style={{ fontSize: 11, color: "#64748b", width: "100%" }}>
            Form version: v13 – Native D1 · Server-Gated ZIP PDFs &amp; Duplicate Guard
          </div>
        </div>

        <div className="app-b-footer">
          <div>ELM International Schools | Passion for Knowledge | Quality Assurance Department</div>
        </div>
      </div>

      {draftsModalOpen ? (
        <div
          className="app-b-drafts-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Saved Drafts"
        >
          <div className="app-b-drafts-modal">
            <div className="app-b-drafts-header">
              <span>Saved Drafts</span>
              <button
                type="button"
                onClick={() => setDraftsModalOpen(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#fff",
                  fontSize: 20,
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ maxHeight: 400, overflowY: "auto", padding: 10 }}>
              {savedDrafts.length === 0 ? (
                <div style={{ padding: 15, color: "#777" }}>No saved drafts found.</div>
              ) : (
                savedDrafts.map((d) => (
                  <div
                    key={d.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: 12,
                      borderBottom: "1px solid #eee",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: "bold", color: "#14284b", fontSize: 15, marginBottom: 4 }}>
                        {d.displayTitle}
                      </div>
                      <div style={{ fontSize: 12, color: "#777" }}>
                        Saved: {fmtDateDMY(d.timestamp)}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => handleResumeDraft(d.id)}
                        style={{
                          background: "#2a7a4e",
                          color: "#fff",
                          border: "none",
                          padding: "6px 12px",
                          borderRadius: 3,
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: "bold",
                        }}
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(d.id)}
                        style={{
                          background: "#c0392b",
                          color: "#fff",
                          border: "none",
                          padding: "6px 12px",
                          borderRadius: 3,
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: "bold",
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
