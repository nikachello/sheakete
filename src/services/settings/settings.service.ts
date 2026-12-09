import { cache } from "react";
import { Prisma } from "@prisma-client";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_SETTINGS,
  SETTING_KEYS,
  settingsSchema,
  type SettingKey,
  type Settings,
} from "@/lib/settings";

/** All settings, defaults filled in. Memoised per request. */
export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await prisma.setting.findMany();
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!(SETTING_KEYS as string[]).includes(row.key)) continue; // retired key
    const key = row.key as SettingKey;
    const parsed = settingsSchema.shape[key].safeParse(row.value);
    // An invalid stored value must not break the admin: keep the default.
    if (parsed.success) (settings as Record<SettingKey, unknown>)[key] = parsed.data;
  }
  return settings;
});

/** Validates and saves the given keys; untouched keys keep their stored value. */
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const valid = settingsSchema.partial().strict().parse(patch);
  await prisma.$transaction(
    Object.entries(valid).map(([key, value]) =>
      prisma.setting.upsert({
        where: { key },
        create: { key, value: value as Prisma.InputJsonValue },
        update: { value: value as Prisma.InputJsonValue },
      }),
    ),
  );
}
