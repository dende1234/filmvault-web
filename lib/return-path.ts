/** A same-origin path to send someone back to after they sign in.
 * Rejects protocol-relative and absolute URLs. */

const SAFE_PATH = /^\/[A-Za-z0-9/_\-.~%@+]*$/;

/** Campaign label from ?ref= / ?utm_source=, same rules as the fv_src cookie. */
export function campaignRef(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 64);
  return clean || null;
}

export function safeReturnPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > 300) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.includes("\\") || value.includes("://")) return null;
  if (/[\u0000-\u001F\u007F]/.test(value)) return null;
  const path = value.split(/[?#]/)[0];
  if (!SAFE_PATH.test(path)) return null;
  if (/^\/(login|register|forgot-password)(\/|$)/.test(path)) return null;
  if (/^\/auth\/callback(\/|$)/.test(path)) return null;
  return value;
}

/** Where a signed-in visitor on /login or /register should land. */
export function applyReturnPath(next: string | null | undefined): { pathname: string; search: string } {
  const safe = safeReturnPath(next);
  if (!safe) return { pathname: "/dashboard", search: "" };
  const hash = safe.indexOf("#");
  const beforeHash = hash >= 0 ? safe.slice(0, hash) : safe;
  const query = beforeHash.indexOf("?");
  return {
    pathname: query >= 0 ? beforeHash.slice(0, query) : beforeHash,
    search: query >= 0 ? beforeHash.slice(query) : "",
  };
}

/** /login or /register with a safe next path and a campaign ref. */
export function authHref(
  page: "login" | "register",
  options?: { next?: string | null; ref?: string | null },
): string {
  const params = new URLSearchParams();
  const ref = campaignRef(options?.ref);
  if (ref) params.set("ref", ref);
  const next = safeReturnPath(options?.next);
  if (next) params.set("next", next);
  const query = params.toString();
  return query ? `/${page}?${query}` : `/${page}`;
}

/** Origin allowed in the confirmation link. A forged Host cannot point it
 * at another site; unknown hosts use the canonical site URL. */
export function authRedirectOrigin(hostHeader: string | null | undefined, siteUrl: string): string {
  const host = (hostHeader ?? "").split(",")[0].trim();
  const hostname = host.replace(/:\d+$/, "").toLowerCase();
  const fallback = siteUrl.replace(/\/$/, "");
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    const port = host.match(/:(\d+)$/)?.[1];
    return `http://${hostname}${port ? `:${port}` : ""}`;
  }
  if (hostname === "filmory.nl" || hostname === "www.filmory.nl") return `https://${hostname}`;
  return fallback;
}

/** Absolute URL Supabase redirects to after the confirmation link.
 * `next` is included only when it is a safe relative path. */
export function confirmRedirectUrl(origin: string, next: string | null | undefined, ref?: string | null): string {
  const url = new URL("/auth/callback", origin.replace(/\/$/, ""));
  const safe = safeReturnPath(next);
  if (safe) url.searchParams.set("next", safe);
  const source = campaignRef(ref);
  if (source) url.searchParams.set("ref", source);
  return url.toString();
}
