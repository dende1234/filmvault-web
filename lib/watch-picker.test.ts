import { describe, expect, it } from "vitest";
import {
  genreChoiceKey,
  genresForKind,
  isLoanedOut,
  mergeGenreChoices,
  pickRandom,
  runtimeBucket,
  shelfForTonight,
  shelfFormatOptions,
  titleIdsMatchingShelf,
  type WatchCopy,
  type WatchFilters,
  yearFromReleaseDate,
} from "@/lib/watch-picker";

function copy(over: Partial<WatchCopy> = {}): WatchCopy {
  return {
    id: "1",
    collectionId: "col",
    itemGroupId: "group",
    tmdbMovieId: 100,
    title: "Film",
    poster: null,
    customCoverPath: null,
    format: "Blu-ray",
    edition: "Standaard",
    watched: false,
    loanedTo: null,
    runtime: 110,
    year: 2010,
    genreIds: [28],
    ...over,
  };
}

const anyFilters: WatchFilters = {
  unwatchedOnly: false,
  runtime: null,
  genreIds: null,
  format: null,
  kind: "all",
};

describe("runtimeBucket", () => {
  it("splits short, standard and long at 100 and 130", () => {
    expect(runtimeBucket(99)).toBe("short");
    expect(runtimeBucket(100)).toBe("standard");
    expect(runtimeBucket(130)).toBe("standard");
    expect(runtimeBucket(131)).toBe("long");
  });

  it("treats a missing or empty runtime as unknown", () => {
    expect(runtimeBucket(null)).toBeNull();
    expect(runtimeBucket(0)).toBeNull();
    expect(runtimeBucket(-5)).toBeNull();
    expect(runtimeBucket(Number.NaN)).toBeNull();
  });
});

describe("yearFromReleaseDate", () => {
  it("reads the year from a TMDB date", () => {
    expect(yearFromReleaseDate("2010-07-16")).toBe(2010);
    expect(yearFromReleaseDate("1999")).toBe(1999);
  });

  it("rejects a missing or nonsense date", () => {
    expect(yearFromReleaseDate(null)).toBeNull();
    expect(yearFromReleaseDate("")).toBeNull();
    expect(yearFromReleaseDate("soon")).toBeNull();
  });
});

describe("shelfForTonight", () => {
  it("keeps unwatched titles and drops watched ones when asked", () => {
    const filters: WatchFilters = { ...anyFilters, unwatchedOnly: true };
    const { available } = shelfForTonight(
      [copy({ id: "new", title: "Nieuw", watched: false }), copy({ id: "seen", itemGroupId: "g2", title: "Gezien", watched: true })],
      filters,
    );
    expect(available.map((c) => c.id)).toEqual(["new"]);
  });

  it("filters by runtime, genre, format and film versus series", () => {
    const filters: WatchFilters = {
      unwatchedOnly: true,
      runtime: "short",
      genreIds: [28],
      format: "Blu-ray",
      kind: "movie",
    };
    const copies = [
      copy({ id: "short", title: "Kort", runtime: 90, genreIds: [28, 12] }),
      copy({ id: "long", itemGroupId: "gl", title: "Lang", runtime: 140, genreIds: [28] }),
      copy({ id: "other-genre", itemGroupId: "gg", title: "Komedie", runtime: 90, genreIds: [35] }),
      copy({ id: "dvd", itemGroupId: "gd", title: "DVD", runtime: 90, genreIds: [28], format: "DVD" }),
      copy({ id: "combo", itemGroupId: "gc", title: "Combo", runtime: 95, genreIds: [28], format: "4K Ultra HD + Blu-ray" }),
      copy({ id: "series", itemGroupId: "gs", title: "Serie", tmdbMovieId: -1399, runtime: 50, genreIds: [28] }),
      copy({ id: "seen", itemGroupId: "gw", title: "Gezien", runtime: 90, genreIds: [28], watched: true }),
      copy({ id: "unknown", itemGroupId: "gu", title: "Onbekend", runtime: null, genreIds: [28] }),
    ];
    const { available } = shelfForTonight(copies, filters);
    expect(available.map((c) => c.id)).toEqual(["combo", "short"]);
  });

  it("can ask for series only", () => {
    const { available } = shelfForTonight(
      [copy({ id: "film", title: "Film" }), copy({ id: "show", itemGroupId: "gs", title: "Show", tmdbMovieId: -5 })],
      { ...anyFilters, kind: "tv" },
    );
    expect(available.map((c) => c.id)).toEqual(["show"]);
  });

  it("never offers a loaned-out copy, and counts it when it otherwise matched", () => {
    const filters: WatchFilters = {
      unwatchedOnly: true,
      runtime: "short",
      genreIds: [28],
      format: "Blu-ray",
      kind: "movie",
    };
    const copies = [
      copy({ id: "home", itemGroupId: "gh", title: "Thuis", runtime: 90 }),
      copy({ id: "away", itemGroupId: "ga", title: "Weg", runtime: 90, loanedTo: "Noor" }),
      copy({ id: "away-long", itemGroupId: "gal", title: "Weg lang", runtime: 150, loanedTo: "Noor" }),
      copy({ id: "away-seen", itemGroupId: "gas", title: "Weg gezien", runtime: 90, watched: true, loanedTo: "Sam" }),
    ];
    const shelf = shelfForTonight(copies, filters);
    expect(shelf.loanedSkipped).toBe(1);
    expect(shelf.available.map((c) => c.id)).toEqual(["home"]);
    for (let i = 0; i < 20; i++) {
      const pick = pickRandom(shelf.available, () => i / 20);
      expect(isLoanedOut(pick?.loanedTo)).toBe(false);
      expect(pick?.id).toBe("home");
    }
  });

  it("keeps the disc when another collection row of the same copy is at home", () => {
    const loaned = copy({ id: "b", collectionId: "c1", loanedTo: "Noor" });
    const home = copy({ id: "a", collectionId: "c2", loanedTo: null });
    const { available, loanedSkipped } = shelfForTonight([loaned, home], anyFilters);
    expect(loanedSkipped).toBe(0);
    expect(available.map((c) => c.id)).toEqual(["a"]);
  });

  it("counts one loaned disc when every row of that copy is out", () => {
    const rows = [
      copy({ id: "b", collectionId: "c1", loanedTo: "Noor" }),
      copy({ id: "a", collectionId: "c2", loanedTo: "  Noor  " }),
    ];
    const { available, loanedSkipped } = shelfForTonight(rows, anyFilters);
    expect(available).toEqual([]);
    expect(loanedSkipped).toBe(1);
  });

  it("suggests one disc when the same copy is filed in two collections", () => {
    const { available } = shelfForTonight(
      [copy({ id: "b", collectionId: "c1" }), copy({ id: "a", collectionId: "c2" })],
      anyFilters,
    );
    expect(available).toHaveLength(1);
    expect(available[0]?.id).toBe("a");
  });

  it("ignores a blank loaned_to", () => {
    expect(isLoanedOut(null)).toBe(false);
    expect(isLoanedOut("")).toBe(false);
    expect(isLoanedOut("   ")).toBe(false);
    const { available, loanedSkipped } = shelfForTonight([copy({ loanedTo: "  " })], anyFilters);
    expect(loanedSkipped).toBe(0);
    expect(available).toHaveLength(1);
  });
});

describe("titleIdsMatchingShelf", () => {
  it("includes a loaned title so genre and runtime can still be checked", () => {
    const ids = titleIdsMatchingShelf(
      [
        copy({ id: "home", itemGroupId: "gh", tmdbMovieId: 10, format: "DVD" }),
        copy({ id: "away", itemGroupId: "ga", tmdbMovieId: 20, loanedTo: "Noor", format: "Blu-ray" }),
        copy({ id: "seen", itemGroupId: "gs", tmdbMovieId: 30, watched: true, format: "Blu-ray" }),
      ],
      { ...anyFilters, unwatchedOnly: true, format: "Blu-ray" },
    );
    expect(ids).toEqual([20]);
  });
});

describe("pickRandom", () => {
  it("returns null for an empty shelf", () => {
    expect(pickRandom([], () => 0)).toBeNull();
  });

  it("rerolls to the only match when there is nothing else", () => {
    expect(pickRandom(["only"], () => 0.9, 0)).toBe("only");
  });

  it("skips the current title when another one matches", () => {
    const items = ["a", "b", "c"];
    expect(pickRandom(items, () => 0, 1)).toBe("a");
    expect(pickRandom(items, () => 0.5, 1)).toBe("c");
    expect(pickRandom(items, () => 0, 0)).toBe("b");
    for (let step = 0; step < 10; step++) {
      expect(pickRandom(items, () => step / 10, 1)).not.toBe("b");
    }
  });
});

describe("genres and formats", () => {
  it("merges movie and tv genres that share a name", () => {
    const choices = mergeGenreChoices([
      [{ id: 28, name: "Actie" }],
      [
        { id: 10759, name: "Actie" },
        { id: 35, name: "Komedie" },
      ],
    ]);
    expect(choices).toEqual([
      { name: "Actie", ids: [28, 10759] },
      { name: "Komedie", ids: [35] },
    ]);
    expect(genreChoiceKey(choices[0]!.ids)).toBe("28,10759");
  });

  it("uses the movie or tv list when the kind filter says so", () => {
    const movies = [{ id: 28, name: "Actie" }];
    const tv = [{ id: 10759, name: "Actie & Avontuur" }];
    expect(genresForKind("movie", movies, tv).map((g) => g.name)).toEqual(["Actie"]);
    expect(genresForKind("tv", movies, tv).map((g) => g.name)).toEqual(["Actie & Avontuur"]);
    expect(genresForKind("all", movies, tv)).toHaveLength(2);
  });

  it("offers single formats, and falls back to whatever is on the shelf", () => {
    expect(shelfFormatOptions(["DVD", "4K Ultra HD + Blu-ray", "Blu-ray"], [])).toEqual(["DVD", "Blu-ray"]);
    expect(shelfFormatOptions([], [{ format: "4K Ultra HD + Blu-ray" }, { format: "DVD" }])).toEqual(["4K Ultra HD", "Blu-ray", "DVD"]);
  });
});
