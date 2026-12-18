import { describe, expect, it } from "vitest";
import { summarizeCollection } from "@/lib/collection-report";

describe("summarizeCollection", () => {
  it("counts a box once, lists formats and sums known prices once", () => {
    expect(
      summarizeCollection([
        { itemGroupId: "a", boxGroupId: "box", isBox: true, format: "Blu-ray", purchasePrice: 30 },
        { itemGroupId: "b", boxGroupId: "box", isBox: true, format: "Blu-ray", purchasePrice: null },
        { itemGroupId: "c", boxGroupId: null, isBox: false, format: "4K Ultra HD", purchasePrice: 19.5 },
        { itemGroupId: "d", boxGroupId: null, isBox: false, format: "DVD", purchasePrice: null },
        { itemGroupId: "c", boxGroupId: null, isBox: false, format: "4K Ultra HD", purchasePrice: 19.5 },
      ]),
    ).toEqual({
      titleCount: 5,
      copyCount: 4,
      boxCount: 1,
      byFormat: [
        { format: "4K Ultra HD", count: 2 },
        { format: "Blu-ray", count: 1 },
        { format: "DVD", count: 1 },
      ],
      total: 49.5,
      priced: 2,
    });
  });

  it("is empty for an empty collection", () => {
    expect(summarizeCollection([])).toEqual({
      titleCount: 0,
      copyCount: 0,
      boxCount: 0,
      byFormat: [],
      total: 0,
      priced: 0,
    });
  });
});
