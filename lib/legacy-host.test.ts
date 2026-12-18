import { describe, expect, it } from "vitest";
import { CANONICAL_ORIGIN, LEGACY_VERCEL_HOST_PATTERN, legacyHostRedirect } from "@/lib/legacy-host";

describe("legacy vercel host redirect", () => {
  const rule = legacyHostRedirect();
  const host = new RegExp(`^${LEGACY_VERCEL_HOST_PATTERN}$`);

  it("is a permanent redirect that keeps the full path", () => {
    expect(rule.permanent).toBe(true);
    expect(rule.source).toBe("/:path*");
    expect(rule.destination).toBe(`${CANONICAL_ORIGIN}/:path*`);
    expect(rule.has).toEqual([{ type: "host", value: LEGACY_VERCEL_HOST_PATTERN }]);
  });

  it("matches only the old production host", () => {
    expect(host.test("film-vault-blush.vercel.app")).toBe(true);
    expect(host.test("www.filmory.nl")).toBe(false);
    expect(host.test("filmory.nl")).toBe(false);
    expect(host.test("film-vault-blush-git-seo.vercel.app")).toBe(false);
    expect(host.test("filmvault-web-git-main.vercel.app")).toBe(false);
    expect(host.test("film-vault-blushXvercel.app")).toBe(false);
    expect(host.test("preview.film-vault-blush.vercel.app")).toBe(false);
  });
});
