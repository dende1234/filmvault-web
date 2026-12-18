/** Old Vercel production host. Dots are escaped because Next.js matches
 * `has.value` as a full-string regular expression (`^value$`). A bare dot
 * would match any character. Preview deployments use a different host and
 * must not match. */
export const LEGACY_VERCEL_HOST_PATTERN = String.raw`film-vault-blush\.vercel\.app`;

export const CANONICAL_ORIGIN = "https://www.filmory.nl";

/** 308 from the old alias to the canonical site. `/:path*` is zero-or-more,
 * so `/` and nested routes both match. Next forwards the query string when
 * the destination does not set its own. */
export function legacyHostRedirect() {
  return {
    source: "/:path*",
    has: [{ type: "host" as const, value: LEGACY_VERCEL_HOST_PATTERN }],
    destination: `${CANONICAL_ORIGIN}/:path*`,
    permanent: true,
  };
}
