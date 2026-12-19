// One money format for the whole admin: "1,015.00 ₾".
const lari = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(n: number): string {
  return `${lari.format(n)} ₾`;
}
