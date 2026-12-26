/** Amounts are kept as strings with a dot, and written with a comma in French. */

export function toAmount(typed: string): string {
  return typed.replace(/\s/g, "").replace(",", ".");
}

export function frenchAmount(amount: string): string {
  return amount.replace(".", ",");
}

export function isAmount(amount: string): boolean {
  return /^(\d+(\.\d*)?|\.\d+)$/.test(amount);
}

/** A price as shown on the page: "12,50". What is not a price stays as typed. */
export function priceText(amount: string): string {
  return frenchAmount(isAmount(amount) ? Number(amount).toFixed(2) : amount);
}
