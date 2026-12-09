import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { CourierPlace, CourierRateRow } from "@/lib/courier";

// ─── Rate grid ────────────────────────────────────────────────────────────

export async function listRates(): Promise<CourierRateRow[]> {
  return prisma.courierRate.findMany({
    orderBy: [{ zone: "asc" }, { maxWeightKg: "asc" }],
    select: { zone: true, maxWeightKg: true, standardFee: true, expressFee: true },
  });
}

/** Replaces the whole grid in one transaction, so a half-saved grid can't exist. */
export async function replaceRates(rows: CourierRateRow[]) {
  await prisma.$transaction([
    prisma.courierRate.deleteMany(),
    prisma.courierRate.createMany({ data: rows }),
  ]);
}

// ─── Places ───────────────────────────────────────────────────────────────

export async function listActivePlaces(): Promise<CourierPlace[]> {
  return prisma.courierLocation.findMany({
    where: { active: true },
    orderBy: [{ municipality: "asc" }, { name: "asc" }],
    select: { id: true, municipality: true, name: true, districtType: true, expressSupported: true },
  });
}

export async function placesStatus() {
  const [active, total, last] = await Promise.all([
    prisma.courierLocation.count({ where: { active: true } }),
    prisma.courierLocation.count(),
    prisma.courierLocation.aggregate({ _max: { syncedAt: true } }),
  ]);
  return { active, total, lastSyncedAt: last._max.syncedAt };
}

const placesPayload = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1).max(64),
      city: z.string().trim().min(1).max(100),
      name: z.string().trim().min(1).max(150),
      districtType: z.number().int().min(0).max(100),
      expressSupported: z.boolean(),
      show: z.boolean(),
    }),
  ),
});

export class SyncRefusedError extends Error {}

/**
 * Pulls the courier's public place list and upserts it. Places that vanished
 * from the list (or are hidden) become inactive rather than deleted, so old
 * orders keep their reference.
 */
export async function syncPlaces(url: string): Promise<{ received: number; active: number }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new SyncRefusedError(`კურიერის სერვერმა დააბრუნა ${res.status}`);
  const { data } = placesPayload.parse(await res.json());

  // Guard against a broken/partial response wiping the list.
  const currentActive = await prisma.courierLocation.count({ where: { active: true } });
  if (data.length < 10 || data.length < currentActive * 0.5) {
    throw new SyncRefusedError(`საეჭვოდ მცირე სია (${data.length}) — სინქრონიზაცია შეჩერდა`);
  }

  const ids = data.map((d) => d.id);
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO "CourierLocation" ("id", "municipality", "name", "districtType", "expressSupported", "active", "syncedAt")
      SELECT u.id, u.municipality, u.name, u.district_type, u.express, u.active, NOW()
      FROM unnest(
        ${ids}::text[],
        ${data.map((d) => d.city)}::text[],
        ${data.map((d) => d.name)}::text[],
        ${data.map((d) => d.districtType)}::int[],
        ${data.map((d) => d.expressSupported)}::boolean[],
        ${data.map((d) => d.show)}::boolean[]
      ) AS u(id, municipality, name, district_type, express, active)
      ON CONFLICT ("id") DO UPDATE SET
        "municipality" = EXCLUDED."municipality",
        "name" = EXCLUDED."name",
        "districtType" = EXCLUDED."districtType",
        "expressSupported" = EXCLUDED."expressSupported",
        "active" = EXCLUDED."active",
        "syncedAt" = EXCLUDED."syncedAt"`,
    prisma.courierLocation.updateMany({
      where: { id: { notIn: ids }, active: true },
      data: { active: false },
    }),
  ]);

  return { received: data.length, active: data.filter((d) => d.show).length };
}

// ─── Product weights ──────────────────────────────────────────────────────

export async function listProductWeights(): Promise<Record<string, number>> {
  const rows = await prisma.productWeight.findMany();
  return Object.fromEntries(rows.map((r) => [r.productId, r.weightKg]));
}

/** null removes the product's own weight (the default unit weight applies). */
export async function saveProductWeight(productId: string, weightKg: number | null) {
  if (weightKg == null) {
    await prisma.productWeight.deleteMany({ where: { productId } });
    return;
  }
  await prisma.productWeight.upsert({
    where: { productId },
    create: { productId, weightKg },
    update: { weightKg },
  });
}
