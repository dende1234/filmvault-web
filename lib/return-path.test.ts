import { describe, expect, it } from "vitest";
import { isFreshSignup } from "@/lib/signup-profile";
import {
  applyReturnPath,
  authHref,
  authRedirectOrigin,
  campaignRef,
  confirmRedirectUrl,
  safeReturnPath,
} from "@/lib/return-path";

describe("return path", () => {
  it("keeps a release or title path and drops open redirects", () => {
    expect(safeReturnPath("/uitgave/8712345678901")).toBe("/uitgave/8712345678901");
    expect(safeReturnPath("/titel/film/603")).toBe("/titel/film/603");
    expect(safeReturnPath("//evil.example")).toBeNull();
    expect(safeReturnPath("https://evil.example")).toBeNull();
    expect(safeReturnPath("/\\evil.example")).toBeNull();
    expect(safeReturnPath("/login")).toBeNull();
    expect(safeReturnPath("/auth/callback")).toBeNull();
    expect(safeReturnPath("/auth/callback?next=/dashboard")).toBeNull();
    expect(applyReturnPath("https://evil.example")).toEqual({ pathname: "/dashboard", search: "" });
  });

  it("builds the signup link with ref and a safe next path", () => {
    expect(authHref("register", { ref: "uitgave", next: "/uitgave/8712345678901" })).toBe(
      "/register?ref=uitgave&next=%2Fuitgave%2F8712345678901",
    );
    expect(authHref("register", { ref: "titel", next: "/titel/serie/1399" })).toBe(
      "/register?ref=titel&next=%2Ftitel%2Fserie%2F1399",
    );
    expect(authHref("login", { next: "https://evil.example", ref: "OK!" })).toBe("/login?ref=ok");
    expect(campaignRef("Facebook Blu-ray")).toBe("facebookblu-ray");
  });

  it("puts only a safe next path on the confirmation redirect", () => {
    expect(confirmRedirectUrl("https://www.filmory.nl", "/uitgave/8712345678901", "uitgave")).toBe(
      "https://www.filmory.nl/auth/callback?next=%2Fuitgave%2F8712345678901&ref=uitgave",
    );
    expect(confirmRedirectUrl("https://www.filmory.nl/", "//evil.example", null)).toBe(
      "https://www.filmory.nl/auth/callback",
    );
    expect(authRedirectOrigin("evil.example", "https://www.filmory.nl")).toBe("https://www.filmory.nl");
    expect(authRedirectOrigin("localhost:3000", "https://www.filmory.nl")).toBe("http://localhost:3000");
    expect(authRedirectOrigin("www.filmory.nl", "https://www.filmory.nl")).toBe("https://www.filmory.nl");
  });
});

describe("isFreshSignup", () => {
  const now = Date.parse("2026-08-01T12:00:00.000Z");

  it("accepts a profile created with the account", () => {
    expect(isFreshSignup("2026-08-01T11:00:00.000Z", "2026-08-01T11:00:01.000Z", now)).toBe(true);
  });

  it("rejects a backfilled profile for an older account", () => {
    expect(isFreshSignup("2026-07-17T08:00:00.000Z", "2026-08-01T11:00:00.000Z", now)).toBe(false);
  });
});
