/**
 * Constants and mapping tables for the ELM Dashboard v1 Monthly IQA Report API.
 * Campus `unit` strings use an en dash (`–`), matching Section 5 of the API specification.
 */

export const ELM_DEFAULT_BASE_URL = "https://emdashboard.elmschools.online/api/v1";

export const ELM_UNIT_LABELS = [
  "E1/H – Main KG",
  "E2/LP – Lower Primary Sacadadiin",
  "E3/UP – Upper Primary Badacas",
  "E4/SB – Secondary Boys Badacas",
  "E5/SG – Secondary Girls Badacas",
  "E6/NHK – New Hargeisa Kindergarten",
  "E7/NHP – New Hargeisa Primary",
  "E8/NHS – New Hargeisa Secondary",
  "E9/MP – Masala Primary",
  "E10/MS – Masala Secondary",
  "E11/MKG – Masala Kindergarten",
  "E12/CK – 200RD Kindergarten",
  "E13/CP – 200RD Primary",
] as const;

export type ElmUnitLabel = (typeof ELM_UNIT_LABELS)[number];
export type RagOption = "Green" | "Amber" | "Red";

const UNIT_RULES: Array<{ campus: RegExp; section: RegExp; unit: ElmUnitLabel }> = [
  { campus: /main\s*kg|e1\/h/i, section: /.*/, unit: "E1/H – Main KG" },
  { campus: /sacadadiin|e2\/lp/i, section: /.*/, unit: "E2/LP – Lower Primary Sacadadiin" },
  { campus: /badacas\s*upper|e3\/up/i, section: /.*/, unit: "E3/UP – Upper Primary Badacas" },
  { campus: /badacas.*boys|e4\/sb/i, section: /.*/, unit: "E4/SB – Secondary Boys Badacas" },
  { campus: /badacas.*girls|e5\/sg/i, section: /.*/, unit: "E5/SG – Secondary Girls Badacas" },
  {
    campus: /new\s*hargeisa.*kg|new\s*hargeisa.*kindergarten|e6\/nhk/i,
    section: /.*/,
    unit: "E6/NHK – New Hargeisa Kindergarten",
  },
  {
    campus: /new\s*hargeisa.*(?:upper\s*primary|lower\s*primary|primary)|e7\/nhp/i,
    section: /.*/,
    unit: "E7/NHP – New Hargeisa Primary",
  },
  {
    campus: /new\s*hargeisa.*secondary|e8\/nhs/i,
    section: /.*/,
    unit: "E8/NHS – New Hargeisa Secondary",
  },
  {
    campus: /new\s*hargeisa/i,
    section: /\bkg\b|kindergarten/i,
    unit: "E6/NHK – New Hargeisa Kindergarten",
  },
  {
    campus: /new\s*hargeisa/i,
    section: /secondary|\bsec\b/i,
    unit: "E8/NHS – New Hargeisa Secondary",
  },
  {
    campus: /new\s*hargeisa/i,
    section: /primary|grade\s*1/i,
    unit: "E7/NHP – New Hargeisa Primary",
  },
  { campus: /masalah?a?\s*primary|e9\/mp/i, section: /.*/, unit: "E9/MP – Masala Primary" },
  { campus: /masalah?a?\s*secondary|e10\/ms/i, section: /.*/, unit: "E10/MS – Masala Secondary" },
  { campus: /masalah?a?\s*(?:kg|kindergarten)|e11\/mkg/i, section: /.*/, unit: "E11/MKG – Masala Kindergarten" },
  { campus: /200\s*(?:street|rd|st).*kg|e12\/ck/i, section: /.*/, unit: "E12/CK – 200RD Kindergarten" },
  { campus: /200\s*(?:street|rd|st).*primary|e13\/cp/i, section: /.*/, unit: "E13/CP – 200RD Primary" },
  {
    campus: /200\s*(?:street|rd|st)/i,
    section: /\bkg\b|kindergarten/i,
    unit: "E12/CK – 200RD Kindergarten",
  },
  {
    campus: /200\s*(?:street|rd|st)/i,
    section: /primary|grade\s*1/i,
    unit: "E13/CP – 200RD Primary",
  },
];

/**
 * Maps a `quaso-dashboard` campus + section pair to one of the 13 strict ELM Dashboard unit labels.
 * Returns `null` when a row represents Main Office, All Campuses, or lacks a required split hint
 * (e.g., `"200 Street"` or `"New Hargeisa Campus"` without KG/Primary/Secondary).
 */
export function resolveApiUnitLabel(
  campus: string | null | undefined,
  sectionOrHint?: string | null
): ElmUnitLabel | null {
  const c = String(campus || "").trim();
  const s = String(sectionOrHint || "").trim();
  if (!c || /main\s*office|central|all\s*campus|cross[- ]?campus|campus not set/i.test(c)) {
    return null;
  }
  for (const rule of UNIT_RULES) {
    if (rule.campus.test(c) && rule.section.test(s)) {
      return rule.unit;
    }
  }
  return null;
}

export function unitSortOrder(unit: string): number {
  const idx = ELM_UNIT_LABELS.indexOf(unit as ElmUnitLabel);
  return idx === -1 ? 999 : idx;
}

export interface KpiRowTemplate {
  kpi: string;
  target: string;
}

/** Exact 8 KPI rows and Section 6 prefilled targets from ELM Dashboard IQA form. */
export const IQA_KPI_TEMPLATES: readonly KpiRowTemplate[] = [
  { kpi: "Planned campus QA visits completed (%)", target: "100%" },
  { kpi: "Lessons observed (number)", target: "" },
  { kpi: "Lessons rated Good or better (%)", target: "" },
  { kpi: "Schemes of work compliance (%)", target: "100%" },
  { kpi: "Lesson preparation compliance (%)", target: "100%" },
  { kpi: "Network syllabus coverage (%)", target: "" },
  { kpi: "IQA action plan items completed on time (%)", target: "" },
  { kpi: "Campuses with overdue P1 actions (number)", target: "0" },
];

export function scoreToRag(
  value: number | null,
  greenMin: number,
  amberMin: number
): RagOption | "" {
  if (value === null || !Number.isFinite(value)) return "";
  if (value >= greenMin) return "Green";
  if (value >= amberMin) return "Amber";
  return "Red";
}

export function worstRag(rags: Array<RagOption | "" | undefined>): RagOption | "" {
  const valid = rags.filter((r): r is RagOption => r === "Green" || r === "Amber" || r === "Red");
  if (valid.length === 0) return "";
  if (valid.includes("Red")) return "Red";
  if (valid.includes("Amber")) return "Amber";
  return "Green";
}
