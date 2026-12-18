import { afterEach, describe, expect, it, vi } from "vitest";
import { loadOgPoster, ogPosterDataUrl, releaseShareDetail, shareCardTitle, titleShareDetail } from "@/lib/brand/share-card";

describe("share card copy", () => {
  it("shows format and a special edition, and hides the default edition", () => {
    expect(releaseShareDetail("Blu-ray", "Steelbook")).toBe("Blu-ray · Steelbook");
    expect(releaseShareDetail("DVD", "Normaal")).toBe("DVD");
    expect(releaseShareDetail("  4K UHD  ", "  ")).toBe("4K UHD");
    expect(releaseShareDetail("", null)).toBe("Uitgave");
  });

  it("counts known releases without inventing a number", () => {
    expect(titleShareDetail(1)).toBe("1 uitgave");
    expect(titleShareDetail(4)).toBe("4 uitgaven");
    expect(titleShareDetail(0)).toBe("Uitgaven");
  });

  it("keeps a long title on one card", () => {
    expect(shareCardTitle("  The Matrix  ")).toBe("The Matrix");
    expect(shareCardTitle("")).toBe("Filmory");
    const long = "A".repeat(120);
    expect(shareCardTitle(long).endsWith("…")).toBe(true);
    expect(shareCardTitle(long).length).toBeLessThanOrEqual(90);
  });
});

describe("poster fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("inlines a small jpeg and rejects anything that is not an image", () => {
    const jpeg = new Uint8Array(40);
    jpeg[0] = 0xff;
    jpeg[1] = 0xd8;
    expect(ogPosterDataUrl("image/jpeg; charset=binary", jpeg)?.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(ogPosterDataUrl("text/html", jpeg)).toBeNull();
    expect(ogPosterDataUrl("image/png", jpeg)).toBeNull();
    expect(ogPosterDataUrl("image/jpeg", new Uint8Array(8))).toBeNull();
  });

  it("does not fetch a poster that is missing or not from TMDB", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadOgPoster(null)).resolves.toBeNull();
    await expect(loadOgPoster("https://evil.example/poster.jpg")).resolves.toBeNull();
    await expect(loadOgPoster("http://image.tmdb.org/t/p/w342/x.jpg")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the poster cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(loadOgPoster("https://image.tmdb.org/t/p/w342/x.jpg")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 404 })));
    await expect(loadOgPoster("https://image.tmdb.org/t/p/w342/x.jpg")).resolves.toBeNull();
  });

  it("inlines a poster that actually came back as an image", async () => {
    const jpeg = new Uint8Array(40);
    jpeg[0] = 0xff;
    jpeg[1] = 0xd8;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(jpeg, { status: 200, headers: { "content-type": "image/jpeg" } })),
    );
    const url = await loadOgPoster("https://image.tmdb.org/t/p/w342/x.jpg");
    expect(url?.startsWith("data:image/jpeg;base64,")).toBe(true);
  });
});
