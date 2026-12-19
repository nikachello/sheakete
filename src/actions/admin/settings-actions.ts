"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CourierZone } from "@prisma-client";
import { requireAccess, requireAdmin } from "@/lib/admin-auth";
import { audit } from "@/services/staff/audit.service";
import { SETTING_LABELS, type SettingKey, type Settings } from "@/lib/settings";
import type { CourierPlace, CourierRateRow } from "@/lib/courier";
import { getSettings, saveSettings as saveSettingsRows } from "@/services/settings/settings.service";
import {
  listActivePlaces,
  listProductWeights,
  listRates,
  replaceRates,
  saveProductWeight as saveProductWeightRow,
  syncPlaces,
  SyncRefusedError,
} from "@/services/settings/courier.service";
import { listCouriers } from "@/services/couriers/settlement.service";
import { applyCostRepair, listUnitCosts, planCostRepair, type CostRepairPlan } from "@/services/orders/cost-fill";

type Result<T = undefined> = { success: true; data?: T } | { success: false; error: string };

function fail(error: unknown, fallback: string): { success: false; error: string } {
  console.error(fallback, error);
  if (error instanceof z.ZodError) return { success: false, error: "არასწორი მნიშვნელობა" };
  if (error instanceof SyncRefusedError) return { success: false, error: error.message };
  return { success: false, error: fallback };
}

function revalidateSettings() {
  // The shop name is in the admin layout; tax shows on finances/dashboard.
  revalidatePath("/admin", "layout");
}

export type CourierSetup = {
  places: CourierPlace[];
  rates: CourierRateRow[];
  productWeights: Record<string, number>;
  /** productId → stock average unit cost, to suggest an order's cost. */
  unitCosts: Record<string, number>;
  /** Active couriers; a picker shows only when there is more than one. */
  couriers: { id: string; name: string; isDefault: boolean }[];
  originMunicipality: string;
  defaultUnitWeightKg: number;
  fallbackDeliveryFee: number;
};

/** Everything the order form needs to price delivery. */
export async function getCourierSetup(): Promise<CourierSetup> {
  await requireAdmin();
  const [places, rates, productWeights, settings, unitCosts, couriers] = await Promise.all([
    listActivePlaces(), listRates(), listProductWeights(), getSettings(), listUnitCosts(), listCouriers(),
  ]);
  return {
    places, rates, productWeights, unitCosts,
    couriers: couriers.filter((c) => c.active).map(({ id, name, isDefault }) => ({ id, name, isDefault })),
    originMunicipality: settings.originMunicipality,
    defaultUnitWeightKg: settings.defaultUnitWeightKg,
    fallbackDeliveryFee: settings.fallbackDeliveryFee,
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Result> {
  try {
    const viewer = await requireAccess("settings");
    await saveSettingsRows(patch);
    await audit(viewer, `შეცვალა პარამეტრები: ${Object.keys(patch).map((k) => SETTING_LABELS[k as SettingKey] ?? k).join(", ")}`);
    revalidateSettings();
    return { success: true };
  } catch (e) {
    // Name the field, so a bad value is easy to find.
    if (e instanceof z.ZodError) {
      const key = e.issues[0]?.path[0] as SettingKey | undefined;
      const label = key ? SETTING_LABELS[key] ?? key : null;
      return { success: false, error: label ? `„${label}“: მნიშვნელობა დაუშვებელია` : "არასწორი მნიშვნელობა" };
    }
    return fail(e, "პარამეტრები ვერ შეინახა");
  }
}

const fee = z.number().finite().nonnegative().max(10_000);
const ratesInput = z
  .array(
    z.object({
      zone: z.enum(CourierZone),
      maxWeightKg: z.number().finite().positive().max(1000),
      standardFee: fee,
      expressFee: fee,
    }),
  )
  .min(1)
  .max(500)
  .refine(
    (rows) => new Set(rows.map((r) => `${r.zone}|${r.maxWeightKg}`)).size === rows.length,
    "ერთი და იგივე წონის ზღვარი ზონაში ორჯერ არის",
  );

export async function saveCourierRates(raw: unknown): Promise<Result> {
  try {
    const viewer = await requireAccess("settings");
    const parsed = ratesInput.safeParse(raw);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "არასწორი ტარიფები" };
    }
    await replaceRates(parsed.data);
    await audit(viewer, "შეცვალა კურიერის ტარიფები");
    revalidateSettings();
    return { success: true };
  } catch (e) {
    return fail(e, "ტარიფები ვერ შეინახა");
  }
}

export async function syncCourierPlaces(): Promise<Result<{ received: number; active: number }>> {
  try {
    await requireAccess("settings");
    const { courierPlacesUrl } = await getSettings();
    const data = await syncPlaces(courierPlacesUrl);
    revalidateSettings();
    return { success: true, data };
  } catch (e) {
    return fail(e, "კურიერის სიის განახლება ვერ მოხერხდა");
  }
}

export async function saveProductWeight(productId: string, weightKg: number | null): Promise<Result> {
  try {
    await requireAccess("settings");
    await saveProductWeightRow(
      z.string().min(1).max(128).parse(productId),
      z.number().finite().positive().max(100).nullable().parse(weightKg),
    );
    revalidateSettings();
    return { success: true };
  } catch (e) {
    return fail(e, "წონა ვერ შეინახა");
  }
}

/** Preview of the one-off fill of orders saved without a unit cost. */
export async function getCostRepairPlan(): Promise<Result<CostRepairPlan>> {
  try {
    await requireAccess("settings");
    return { success: true, data: await planCostRepair() };
  } catch (error) {
    return fail(error, "ვერ ჩაიტვირთა");
  }
}

export async function runCostRepair(): Promise<Result<number>> {
  try {
    const viewer = await requireAccess("settings");
    const filled = await applyCostRepair();
    await audit(viewer, `შეავსო თვითღირებულება ${filled} შეკვეთაზე`);
    revalidatePath("/admin", "layout");
    return { success: true, data: filled };
  } catch (error) {
    return fail(error, "შევსება ვერ მოხერხდა");
  }
}
