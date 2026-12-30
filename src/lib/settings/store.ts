import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { SETTING_DEFAULTS, SETTING_KEYS, type SettingKey } from "./defaults";

export type AppSettingsSnapshot = {
  [K in SettingKey]: (typeof SETTING_DEFAULTS)[K];
};

/** Seeds any missing default settings rows into `app_settings` idempotently. */
export async function ensureDefaultSettings(d1: D1Database, actorEmail = "system"): Promise<void> {
  const db = getDb(d1);
  const existing = await db.select({ key: appSettings.key }).from(appSettings);
  const present = new Set(existing.map((r) => r.key));
  const now = new Date().toISOString();

  for (const key of SETTING_KEYS) {
    if (!present.has(key)) {
      await db
        .insert(appSettings)
        .values({
          key,
          valueJson: JSON.stringify(SETTING_DEFAULTS[key]),
          updatedBy: actorEmail,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }
}

export async function getAllSettings(d1: D1Database): Promise<{
  values: AppSettingsSnapshot;
  meta: Record<string, { updatedBy: string | null; updatedAt: string }>;
}> {
  const db = getDb(d1);
  let rows = await db.select().from(appSettings);

  // Only seed missing keys if table doesn't yet have every known setting row
  const presentKeys = new Set(rows.map((r) => r.key));
  const missingKeys = (SETTING_KEYS as string[]).filter((k) => !presentKeys.has(k));
  if (missingKeys.length > 0) {
    const now = new Date().toISOString();
    for (const key of missingKeys) {
      await db
        .insert(appSettings)
        .values({
          key,
          valueJson: JSON.stringify(SETTING_DEFAULTS[key as SettingKey]),
          updatedBy: "system",
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
    rows = await db.select().from(appSettings);
  }

  const values = structuredClone(SETTING_DEFAULTS) as AppSettingsSnapshot;
  const meta: Record<string, { updatedBy: string | null; updatedAt: string }> = {};

  for (const r of rows) {
    if ((SETTING_KEYS as string[]).includes(r.key)) {
      const k = r.key as SettingKey;
      try {
        const parsed = JSON.parse(r.valueJson);
        (values as Record<string, unknown>)[k] =
          k === "role_perms" && parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? { ...SETTING_DEFAULTS.role_perms, ...(parsed as Record<string, string[]>) }
            : parsed;
      } catch {
        // Fallback to default if stored JSON is malformed
      }
      meta[r.key] = { updatedBy: r.updatedBy, updatedAt: r.updatedAt };
    }
  }

  return { values, meta };
}

export async function getSettingValue<K extends SettingKey>(
  d1: D1Database,
  key: K
): Promise<(typeof SETTING_DEFAULTS)[K]> {
  const db = getDb(d1);
  const rows = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
  if (rows[0]) {
    try {
      const parsed = JSON.parse(rows[0].valueJson);
      if (key === "role_perms" && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return {
          ...SETTING_DEFAULTS.role_perms,
          ...(parsed as Record<string, string[]>),
        } as (typeof SETTING_DEFAULTS)[K];
      }
      return parsed as (typeof SETTING_DEFAULTS)[K];
    } catch {
      return SETTING_DEFAULTS[key];
    }
  }
  return SETTING_DEFAULTS[key];
}

export async function saveSettingValue<K extends SettingKey>(
  d1: D1Database,
  key: K,
  value: (typeof SETTING_DEFAULTS)[K],
  actor: { id: string; email: string }
): Promise<void> {
  const db = getDb(d1);
  const prev = await getSettingValue(d1, key);
  const now = new Date().toISOString();
  const nextJson = JSON.stringify(value);

  await db
    .insert(appSettings)
    .values({
      key,
      valueJson: nextJson,
      updatedBy: actor.email,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: nextJson,
        updatedBy: actor.email,
        updatedAt: now,
      },
    });

  await recordAudit(d1, {
    actorUserId: actor.id,
    actorEmail: actor.email,
    action: "setting_updated",
    entityType: "setting",
    entityId: key,
    oldValue: prev,
    newValue: value,
  });
}
