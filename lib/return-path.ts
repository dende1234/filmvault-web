/** A same-origin path to send someone back to after they sign in.
 * Rejects protocol-relative and absolute URLs. */

const SAFE_PATH = /^\/[A-Za-z0-9/_\-.~%@+]*$/;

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
  return value;
}

/** Where a signed-in visitor on /login should land. */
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
