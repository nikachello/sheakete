// Shop settings: shared, client-safe definitions.
// Storage lives in src/services/settings; nothing here touches the database.
import { z } from "zod";

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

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
  /** The shop's time zone: decides where "today" starts (servers run in UTC). */
  timeZone: z
    .string()
    .trim()
    .refine(isTimeZone, "უცნობი დროის სარტყელი")
    .default("Asia/Tbilisi"),

  /** Today screen: a new lead not called within this many minutes is flagged. */
  callWithinMinutes: z.number().int().min(5).max(24 * 60).default(60),
  /** Today screen: a confirmed order waiting longer than this is late to ship. */
  shipWithinHours: z.number().int().min(1).max(24 * 14).default(24),
  /** Today screen: a parcel with the courier longer than this needs checking. */
  transitAlertDays: z.number().int().min(1).max(60).default(5),
  /** Today screen: delivered money not remitted by the courier after this is overdue. */
  remittanceAlertDays: z.number().int().min(1).max(60).default(7),
  /** Today screen: warn when no new lead has come in for this many hours. */
  quietLeadsHours: z.number().int().min(1).max(24 * 14).default(24),
  /** Call screen: an unanswered lead comes back to the queue after this many minutes. */
  noAnswerRetryMinutes: z.number().int().min(5).max(24 * 60 * 7).default(120),
  /** Call screen: what to say. {name}, {product}, {price} and {city} are filled in. */
  callScript: z
    .string()
    .trim()
    .max(2000)
    .default(
      "გამარჯობა, {name}! გირეკავთ შეაკეთედან — თქვენ შეუკვეთეთ {product}, {price}.\n" +
        "დაგვიდასტურეთ, გინდათ შეკვეთა? გადახდა ადგილზე, კურიერთან.\n" +
        "დამიზუსტეთ ქალაქი და მისამართი, სად მოგიტანოთ?",
    ),
  /** Stock: days a new purchase takes to arrive; stock running out sooner is flagged. */
  restockLeadDays: z.number().int().min(1).max(180).default(14),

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

  /** Meta ad account to pull spend from ("act_123…" or the bare number). Empty = sync off. */
  metaAdAccountId: z
    .string()
    .trim()
    .regex(/^((act_)?\d{5,25})?$/, "ანგარიშის ID მხოლოდ ციფრებია (act_ შეიძლება)")
    .default(""),
  /** Whose card Meta charges: the founder's (company owes it back) or the company's bank. */
  metaAdsPayer: z.enum(["founder", "company"]).default("founder"),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingKey = keyof Settings;
export const SETTING_KEYS = Object.keys(settingsSchema.shape) as SettingKey[];
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

/** Georgian names of settings, for error messages. */
export const SETTING_LABELS: Partial<Record<SettingKey, string>> = {
  shopName: "მაღაზიის სახელი",
  turnoverTaxRate: "ბრუნვის გადასახადი",
  timeZone: "დროის სარტყელი",
  callWithinMinutes: "ახალ ლიდს დავურეკოთ",
  shipWithinHours: "დადასტურებული გაიგზავნოს",
  transitAlertDays: "კურიერთან გადამოწმება",
  remittanceAlertDays: "კურიერის ჩარიცხვა დაგვიანებულია",
  quietLeadsHours: "ახალი ლიდი არ შემოსულა",
  noAnswerRetryMinutes: "უპასუხო ლიდი რიგში ბრუნდება",
  callScript: "ზარის ტექსტი",
  restockLeadDays: "ახალი შესყიდვა ჩამოდის",
  originMunicipality: "საიდან იგზავნება ამანათები",
  defaultUnitWeightKg: "ერთეულის წონა",
  fallbackDeliveryFee: "საფასური, თუ ადგილი სიაში არ არის",
  metaAdAccountId: "რეკლამის ანგარიშის ID",
};
