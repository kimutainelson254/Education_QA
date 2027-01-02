/**
 * Default configuration carried over from App_A_Departmental/Code.js.
 * Staff names, personal emails and secrets are NEVER placed here;
 * those are managed dynamically via People & Access and Settings in D1.
 */

export const USER_ROLES = [
  "HOD",
  "QUASO",
  "Data Analyst",
  "Education Manager",
  "Headteacher",
  "Principal",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Includes legacy combined string so historical DB rows stay valid alongside separated roles. */
export const ALL_VALID_USER_ROLES = [
  ...USER_ROLES,
  "Principal / Headteacher",
] as const;

export function isSchoolLeaderRole(role: string | null | undefined): boolean {
  return role === "Headteacher" || role === "Principal" || role === "Principal / Headteacher";
}

export interface CampusConfig {
  name: string;
  sections: string[];
  aliases?: string[];
}

export interface NewHargeisaUnitConfig {
  name: string;
  sections: string[];
  title: string;
  headName: string;
  headEmail: string;
}

export interface ThresholdSettings {
  lessonsPerDay: number;
  greenScoreMin: number;
  redScoreMax: number;
  watchScoreMax: number;
  actionOverdueDays: number;
  defaultDailyTarget: number;
  aiDailyCap: number;
  inviteExpiryDays: number;
  sessionDays: number;
}

export interface ReminderSettings {
  dailyMissingEnabled: boolean;
  dailyMissingHourEat: number;
  weeklyReminderEnabled: boolean;
  weeklyReminderHourEat: number;
  monthlyReminderEnabled: boolean;
  monthlyReminderHourEat: number;
  actionOverdueEnabled: boolean;
  workplanMissingEnabled: boolean;
  invitePendingEnabled: boolean;
  hodLateAlertEnabled: boolean;
  dailyEmailLimit: number;
}

export const DEFAULT_ROLE_PERMS: Record<UserRole, string[]> = {
  HOD: [
    "reports",
    "lesson.observation",
    "compile",
    "tracker",
    "teachers",
    "teachers.edit",
    "observers",
    "observers.edit",
    "analyst.upload",
    "all.observations",
    "workplan",
    "workplan.build",
    "workplan.all",
    "verify",
    "people.manage",
    "settings.manage",
    "audit.view",
  ],
  QUASO: ["reports", "lesson.observation", "observers", "workplan"],
  "Data Analyst": ["analyst", "analyst.upload", "teachers", "observers", "all.observations", "workplan"],
  "Education Manager": [
    "teachers",
    "observers",
    "all.observations",
    "workplan",
    "workplan.all",
  ],
  Headteacher: ["lesson.observation", "observers", "teachers"],
  Principal: ["lesson.observation", "observers", "teachers"],
};

export const DEFAULT_SECTION_HEAD_PERMS: string[] = ["compile"];

export const DEFAULT_CATEGORIES: string[] = [
  "Safety & Facilities",
  "Academic Standards",
  "Curriculum Integrity",
  "Staffing & Logistics",
];

export const DEFAULT_SECTION_LIST: string[] = [
  "KG",
  "Grade 1 (Lower Primary)",
  "Lower Primary",
  "Upper Primary",
  "Secondary",
];

/** Canonical school sections used for section-specific calendar holidays. */
export const CALENDAR_SCHOOL_SECTIONS = [
  "KG",
  "Lower Primary",
  "Upper Primary",
  "Secondary",
] as const;
export type CalendarSchoolSection = (typeof CALENDAR_SCHOOL_SECTIONS)[number];

export const DEFAULT_NO_CAMPUS = "Campus not set";

export const DEFAULT_THRESHOLDS: ThresholdSettings = {
  lessonsPerDay: 3,
  greenScoreMin: 85,
  redScoreMax: 50,
  watchScoreMax: 65,
  actionOverdueDays: 14,
  defaultDailyTarget: 1,
  aiDailyCap: 30,
  inviteExpiryDays: 7,
  sessionDays: 30,
};

export const DEFAULT_CAMPUSES: CampusConfig[] = [
  { name: "Main KG", sections: ["KG"] },
  { name: "Masalaha KG", sections: ["KG", "Grade 1 (Lower Primary)"] },
  { name: "200 Street", sections: ["KG", "Lower Primary", "Upper Primary"] },
  { name: "Masalaha Primary", sections: ["Lower Primary", "Upper Primary"] },
  { name: "Sacadadiin Campus", sections: ["Lower Primary"], aliases: ["Sacadadiin"] },
  {
    name: "New Hargeisa Campus",
    sections: ["KG", "Lower Primary", "Upper Primary", "Secondary"],
    aliases: ["New Hargeisa"],
  },
  { name: "Badacas Upper Primary", sections: ["Upper Primary"] },
  {
    name: "Badacas Secondary Boys Section",
    sections: ["Secondary"],
    aliases: ["Badacas Secondary|Boys", "Badacas Boys"],
  },
  {
    name: "Badacas Secondary Girls Section",
    sections: ["Secondary"],
    aliases: ["Badacas Secondary|Girls", "Badacas Girls"],
  },
  { name: "Masalaha Secondary", sections: ["Secondary"] },
];

export const DEFAULT_NEW_HARGEISA_UNITS: NewHargeisaUnitConfig[] = [
  {
    name: "New Hargeisa – KG & Lower Primary",
    sections: ["KG", "Grade 1 (Lower Primary)", "Lower Primary"],
    title: "Head of KG & Lower Primary (New Hargeisa)",
    headName: "",
    headEmail: "",
  },
  {
    name: "New Hargeisa – Upper Primary",
    sections: ["Upper Primary"],
    title: "Head of Upper Primary (New Hargeisa)",
    headName: "",
    headEmail: "",
  },
  {
    name: "New Hargeisa – Secondary",
    sections: ["Secondary"],
    title: "Head of Secondary (New Hargeisa)",
    headName: "",
    headEmail: "",
  },
];

export interface AcademicSemesterConfig {
  id: string;
  name: string;
  start: string;
  end: string;
}

export interface AcademicYearConfig {
  id: string;
  label: string;
  semesters: AcademicSemesterConfig[];
}

export interface WorkplanMemberRule {
  id: string;
  officerEmail: string;
  officerName: string;
  scope: "always" | "month";
  month?: string;
  campus?: string;
  campuses?: string[];
  startDate?: string;
  endDate?: string;
  alternativeAction: "auto_campus" | "main_office" | "off_visit" | "other_campus";
  alternativeCampus?: string;
  reason: string;
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  dailyMissingEnabled: true,
  dailyMissingHourEat: 20,
  weeklyReminderEnabled: true,
  weeklyReminderHourEat: 13,
  monthlyReminderEnabled: true,
  monthlyReminderHourEat: 13,
  actionOverdueEnabled: true,
  workplanMissingEnabled: true,
  invitePendingEnabled: true,
  hodLateAlertEnabled: true,
  dailyEmailLimit: 90,
};

export const SETTING_DEFAULTS = {
  role_perms: DEFAULT_ROLE_PERMS as Record<string, string[]>,
  section_head_perms: DEFAULT_SECTION_HEAD_PERMS,
  thresholds: DEFAULT_THRESHOLDS,
  reminders: DEFAULT_REMINDERS,
  categories: DEFAULT_CATEGORIES,
  sections: DEFAULT_SECTION_LIST,
  campuses: DEFAULT_CAMPUSES,
  new_hargeisa_units: DEFAULT_NEW_HARGEISA_UNITS,
  report_scope: {} as Record<string, string[]>,
  covered_by: {} as Record<string, string>,
  academic_calendar: {
    term1Start: "" as string,
    term1End: "" as string,
    term2Start: "" as string,
    term2End: "" as string,
    activeTermId: "auto" as string,
    academicYears: [] as AcademicYearConfig[],
    holidays: [] as string[],
    holidayRanges: [] as Array<{
      label?: string;
      start: string;
      end: string;
      sections?: string[];
    }>,
  },
  teacher_reviews: {} as Record<
    string,
    {
      reviewedAt: string;
      reviewedBy: string;
      reviewedByEmail: string;
      campus: string;
      addedCount?: number;
      leftCount?: number;
    }
  >,
  education_manager_email: "" as string,
  workplan_member_rules: [] as WorkplanMemberRule[],
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];
