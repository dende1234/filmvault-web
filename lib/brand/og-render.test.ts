import { describe, expect, it } from "vitest";
import { shareOgImage } from "@/lib/brand/og";

const TINY_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5OjcBCgoKDQwNGg8PGjclHyU3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3N//AABEIAAEAAQMBIgACEQEDEQH/xAAbAAABBQEBAAAAAAAAAAAAAAAEAQIDBQYHB//EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH3/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQL/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Av/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8h/9k=";

async function png(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(bytes[0]).toBe(0x89);
  expect(bytes[1]).toBe(0x50);
  expect(bytes.length).toBeGreaterThan(1000);
}

describe("share card render", () => {
  it("writes a png without a poster", async () => {
    await png(await shareOgImage({ title: "The Matrix", detail: "Blu-ray · Steelbook", poster: null }));
  });

  it("drops a remote poster url and still writes a png", async () => {
    await png(await shareOgImage({ title: "Show", detail: "4 uitgaven", poster: "https://image.tmdb.org/t/p/w342/missing.jpg" }));
  });

  it("paints an inlined poster", async () => {
    await png(await shareOgImage({ title: "The Matrix", detail: "1 uitgave", poster: TINY_JPEG }));
  });

  it("falls back when the inlined poster cannot be decoded", async () => {
    await png(await shareOgImage({ title: "The Matrix", detail: "DVD", poster: "data:image/jpeg;base64,AAAA" }));
  });
});
