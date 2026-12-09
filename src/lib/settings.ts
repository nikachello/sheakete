// Shop settings: shared, client-safe definitions.
// Storage lives in src/services/settings; nothing here touches the database.
import { z } from "zod";

/**
 * Every shop-level setting, with its default. Stored one row per key in the
 * Setting table; a missing or invalid row falls back to the default here, so
 * adding a setting never needs a data migration.
 */
export const settingsSchema = z.object({
  /** Shown in the admin sidebar. */
  shopName: z.string().trim().min(1).max(60).default("Sheakete"),
  /** Turnover tax, % of revenue (e.g. 1 for Georgian small-business status). 0 = not tracked. */
  turnoverTaxRate: z.number().finite().min(0).max(100).default(0),

  /** Where parcels are sent from: decides "same city" / "local village" zones. */
  originMunicipality: z.string().trim().min(1).max(80).default("თბილისი"),
  /** Packed weight per unit for products without their own weight. */
  defaultUnitWeightKg: z.number().finite().positive().max(100).default(1),
  /** Delivery fee when the place is typed by hand and isn't in the courier's list. */
  fallbackDeliveryFee: z.number().finite().nonnegative().max(10_000).default(0),
  /** Public JSON list of the courier's places (see syncCourierPlaces). */
  courierPlacesUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("https://"), "https only")
    .default("https://meta-delivery-api-prod.azurewebsites.net/api/v1/CityDistricts/GetAll/ka-Geo"),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingKey = keyof Settings;
export const SETTING_KEYS = Object.keys(settingsSchema.shape) as SettingKey[];
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});
