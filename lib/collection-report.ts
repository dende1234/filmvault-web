/** Numbers for the printable backup / home-insurance report. Pure, so the
 * print page and the tests share one definition of "a copy". */

import { totalValue } from "@/lib/purchase";

export type ReportItem = {
  itemGroupId: string;
  /** Set together with isBox. Films in one box share this id. */
  boxGroupId: string | null;
  isBox: boolean;
  format: string;
  purchasePrice: number | null;
};

export type CollectionSummary = {
  /** Films and series episodes-as-titles, before boxes are folded. */
  titleCount: number;
  /** Physical pieces: a box counts as one. */
  copyCount: number;
  boxCount: number;
  /** Physical pieces per format, busiest format first. */
  byFormat: { format: string; count: number }[];
  /** Sum of known purchase prices, each physical copy once. */
  total: number;
  /** How many physical copies had a price. */
  priced: number;
};

type Line = { format: string; box: boolean; prices: { item_group_id: string; purchase_price: number | null }[] };

/** Folds box rows into one piece, then counts formats and purchase value. */
export function summarizeCollection(items: ReportItem[]): CollectionSummary {
  const lines: Line[] = [];
  const boxes = new Map<string, Line>();
  for (const item of items) {
    const price = { item_group_id: item.itemGroupId, purchase_price: item.purchasePrice };
    const box = item.isBox ? item.boxGroupId : null;
    if (box) {
      const line = boxes.get(box);
      if (line) line.prices.push(price);
      else {
        const created: Line = { format: item.format || "–", box: true, prices: [price] };
        boxes.set(box, created);
        lines.push(created);
      }
    } else lines.push({ format: item.format || "–", box: false, prices: [price] });
  }

  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line.format, (counts.get(line.format) ?? 0) + 1);
  const value = totalValue(lines.flatMap((line) => line.prices));
  return {
    titleCount: items.length,
    copyCount: lines.length,
    boxCount: lines.filter((line) => line.box).length,
    byFormat: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([format, count]) => ({ format, count })),
    total: value.total,
    priced: value.priced,
  };
}
