const POSTER_HOST = "image.tmdb.org";
const MAX_POSTER_BYTES = 1_500_000;

const POSTER_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/** Gold line on a release share card: format, plus the edition when it is
 * not the default. */
export function releaseShareDetail(type: string, editie: string | null | undefined): string {
  const format = type.trim();
  const edition = editie?.trim() ?? "";
  if (edition && edition !== "Normaal") return format ? `${format} · ${edition}` : edition;
  return format || "Uitgave";
}

/** Gold line on a title share card: how many physical releases we know. */
export function titleShareDetail(count: number): string {
  if (count === 1) return "1 uitgave";
  if (Number.isInteger(count) && count > 1) return `${count} uitgaven`;
  return "Uitgaven";
}

export function shareCardTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= 90) return clean || "Filmory";
  return `${clean.slice(0, 89).trimEnd()}…`;
}

function posterUrlAllowed(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === POSTER_HOST;
  } catch {
    return false;
  }
}

function posterType(contentType: string | null): string | null {
  const type = contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
  return POSTER_TYPES.has(type) ? type : null;
}

function looksLikeImage(type: string, bytes: Uint8Array): boolean {
  if (bytes.length < 32) return false;
  if (type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50;
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  if (type === "image/gif") return bytes[0] === 0x47 && bytes[1] === 0x49;
  if (type === "image/webp") return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  return false;
}

/** A data URL Satori can paint, or null when the bytes are not a poster. */
export function ogPosterDataUrl(contentType: string | null, bytes: Uint8Array): string | null {
  const type = posterType(contentType);
  if (!type || bytes.byteLength > MAX_POSTER_BYTES || !looksLikeImage(type, bytes)) return null;
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** Fetch a TMDB poster and inline it. Any failure, including a missing URL,
 * returns null so the share card can render without the image. */
export async function loadOgPoster(url: string | null | undefined): Promise<string | null> {
  if (!url || !posterUrlAllowed(url)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_POSTER_BYTES) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return ogPosterDataUrl(response.headers.get("content-type"), bytes);
  } catch {
    return null;
  }
}
