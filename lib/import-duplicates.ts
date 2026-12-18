/** Which import rows are already in the member's collection, or repeated
 * inside the file. The review step skips these unless the member ticks them.
 * Matching prefers the barcode, then the same TMDB title and release, then
 * title + year. A shared barcode with several titles is a box, not a duplicate. */

import { normalizeBarcode } from "@/lib/barcode";

export type OwnedCopyKey = {
  barcode: string;
  tmdbId: number;
  title: string;
  year: string | null;
  type: string;
  editie: string;
};

export type ImportIdentity = {
  ref: string;
  barcode: string | null;
  tmdbId: number | null;
  title: string;
  year: string | null;
  type: string;
  editie: string;
  /** Letterboxd viewing and wishlist rows are not physical copies. */
  physical: boolean;
};

export type DuplicateReason = "barcode" | "release" | "title" | "file";

function norm(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function codeOf(barcode: string | null | undefined): string {
  return normalizeBarcode(barcode ?? "");
}

/** Empty cells don't contradict. A filled cell that differs is another release. */
function releaseAgrees(owned: OwnedCopyKey, row: ImportIdentity): boolean {
  if (row.type.trim() && owned.type.trim() && norm(row.type) !== norm(owned.type)) return false;
  if (row.editie.trim() && owned.editie.trim() && norm(row.editie) !== norm(owned.editie)) return false;
  return true;
}

function titleMatch(owned: OwnedCopyKey, row: ImportIdentity): boolean {
  if (!row.title.trim() || norm(owned.title) !== norm(row.title)) return false;
  if (owned.year && row.year && owned.year !== row.year) return false;
  if (!releaseAgrees(owned, row)) return false;
  // A bare title, with no year and no format, is too weak (remakes).
  if (row.year) return true;
  return !!row.type.trim();
}

export function findDuplicates(rows: ImportIdentity[], owned: OwnedCopyKey[]): Map<string, DuplicateReason> {
  const out = new Map<string, DuplicateReason>();
  const ownedBarcodes = new Set(owned.map((o) => codeOf(o.barcode)).filter(Boolean));
  const physical = rows.filter((row) => row.physical);

  for (const row of physical) {
    const code = codeOf(row.barcode);
    if (code && ownedBarcodes.has(code)) {
      out.set(row.ref, "barcode");
      continue;
    }
    if (row.tmdbId != null) {
      // A different barcode is a different pressing, even of the same film.
      if (!code && owned.some((o) => o.tmdbId === row.tmdbId && releaseAgrees(o, row))) out.set(row.ref, "release");
      continue;
    }
    if (!code && owned.some((o) => titleMatch(o, row))) out.set(row.ref, "title");
  }

  const titlesByCode = new Map<string, Set<string>>();
  for (const row of physical) {
    const code = codeOf(row.barcode);
    if (!code) continue;
    const titles = titlesByCode.get(code) ?? new Set<string>();
    titles.add(norm(row.title) || row.ref);
    titlesByCode.set(code, titles);
  }
  const boxCodes = new Set([...titlesByCode.entries()].filter(([, titles]) => titles.size > 1).map(([code]) => code));

  const seen = new Set<string>();
  for (const row of physical) {
    if (out.has(row.ref)) continue;
    const code = codeOf(row.barcode);
    if (code && boxCodes.has(code)) continue;
    const key = code
      ? `b:${code}|${norm(row.title)}`
      : row.tmdbId != null
        ? `t:${row.tmdbId}|${norm(row.type)}|${norm(row.editie)}`
        : `n:${norm(row.title)}|${row.year ?? ""}|${norm(row.type)}|${norm(row.editie)}`;
    if (!code && row.tmdbId == null && !norm(row.title)) continue;
    if (seen.has(key)) out.set(row.ref, "file");
    else seen.add(key);
  }
  return out;
}
