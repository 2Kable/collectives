/** Changes of the list of prices. */
import type { PaymentItem, Price } from "@/types/eventEditor";
import { shiftDate } from "./dates";

export function newPrice(title: string): Price {
  return {
    id: null,
    title,
    amount: "0",
    startDate: null,
    endDate: null,
    maxUses: null,
    enabled: true,
    restrictions: [],
    useCount: 0,
  };
}

/** Used prices cannot be deleted: they are disabled, like when the server replaces them. */
function retire(items: PaymentItem[]): PaymentItem[] {
  return items.flatMap((item) => {
    const prices = item.prices
      .filter((price) => price.useCount > 0)
      .map((price) => ({ ...price, enabled: false }));
    return prices.length ? [{ ...item, prices }] : [];
  });
}

/**
 * Adds the prices of another event, their dates moved by `days`. An object of
 * the same name receives them, as two cannot share a name.
 */
export function copyPrices(
  present: PaymentItem[],
  copied: PaymentItem[],
  replace: boolean,
  days: number,
): PaymentItem[] {
  const items = replace ? retire(present) : [...present];
  for (const source of copied) {
    const prices = source.prices.map((price) => ({
      ...price,
      startDate: shiftDate(price.startDate, days),
      endDate: shiftDate(price.endDate, days),
    }));
    const title = source.title.trim().toLowerCase();
    const same = items.findIndex((item) => item.title.trim().toLowerCase() === title);
    if (same < 0) {
      items.push({ ...source, prices });
    } else {
      items[same] = { ...items[same], prices: [...items[same].prices, ...prices] };
    }
  }
  return items;
}
