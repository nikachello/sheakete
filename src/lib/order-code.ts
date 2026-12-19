// A short number to say on the phone or write on a parcel: the first six
// characters of the order's id, "#3F9A1C". The orders search finds it.

export function orderCode(id: string): string {
  return `#${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}
