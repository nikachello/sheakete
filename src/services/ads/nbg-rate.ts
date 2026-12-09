// Official ₾ exchange rates from the National Bank of Georgia (public, no key).

const NBG_URL = "https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/";

/** ₾ for 1 unit of `currency` on `day` ("YYYY-MM-DD"). */
export async function nbgRate(currency: string, day: string): Promise<number> {
  if (currency === "GEL") return 1;
  const url = `${NBG_URL}?currencies=${encodeURIComponent(currency)}&date=${day}`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`ეროვნული ბანკის კურსი ვერ მივიღეთ (${res.status})`);
  const body = (await res.json()) as { currencies?: { code: string; quantity: number; rate: number }[] }[];
  const c = body?.[0]?.currencies?.find((x) => x.code === currency);
  const rate = c ? c.rate / (c.quantity || 1) : NaN;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error(`${currency}-ის კურსი ${day}-ისთვის ვერ მოიძებნა`);
  return rate;
}
