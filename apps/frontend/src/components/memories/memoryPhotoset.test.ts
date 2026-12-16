import type { Memory, PigPhoto } from "@librephotos/api-client";
import { MemoryType } from "@librephotos/api-client";
import { describe, expect, test } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { tempPigPhoto } from "../../util/util";
import { memoriesAreCapped, memoriesPhotoCount, memoriesToFlatItems, memoriesToPhotoGroups } from "./memoryPhotoset";

function photo(id: string): PigPhoto {
  return { ...tempPigPhoto(id), image_hash: `hash-${id}`, isTemp: false };
}

function memory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: "years_ago-2024",
    type: MemoryType.YEARS_AGO,
    years_ago: 2,
    year: 2024,
    date: "2024-08-24",
    start_date: "2024-08-24",
    end_date: "2024-08-24",
    location: "",
    person: null,
    age: null,
    numberOfItems: 1,
    cover: photo("a"),
    items: [photo("a")],
    ...overrides,
  };
}

describe("memoriesToPhotoGroups", () => {
  test("makes one timeline group per memory, in memory order", () => {
    const groups = memoriesToPhotoGroups([
      memory({ id: "years_ago-2024", date: "2024-08-24" }),
      memory({ id: "years_ago-2021", date: "2021-08-25", location: "Rome, Italy", items: [photo("b")] }),
    ]);

    expect(groups.map(group => group.id)).toEqual(["years_ago-2024", "years_ago-2021"]);
    expect(groups[1]?.date).toBe("2021-08-25");
    expect(groups[1]?.location).toBe("Rome, Italy");
    expect(groups.every(group => group.incomplete === false)).toBe(true);
  });

  test("counts a group by the photos it carries, not by the memory's size", () => {
    // A group that claims more than it holds makes the grid reserve space for
    // photos that were never sent.
    const group = defined(memoriesToPhotoGroups([memory({ numberOfItems: 400, items: [photo("a"), photo("b")] })])[0]);
    expect(group.numberOfItems).toBe(2);
    expect(group.items).toHaveLength(2);
  });
});

describe("memoriesToFlatItems", () => {
  test("concatenates every memory's photos in order -- what play all plays", () => {
    const items = memoriesToFlatItems([
      memory({ items: [photo("a"), photo("b")] }),
      memory({ id: "years_ago-2021", items: [photo("c")] }),
    ]);
    expect(items.map(item => item.id)).toEqual(["a", "b", "c"]);
  });

  test("is empty when there is nothing to remember", () => {
    expect(memoriesToFlatItems([])).toEqual([]);
  });
});

describe("memoriesPhotoCount", () => {
  test("adds up what the day holds, not what was sent", () => {
    const memories = [
      memory({ numberOfItems: 400, items: [photo("a")] }),
      memory({ numberOfItems: 2, items: [photo("b")] }),
    ];
    expect(memoriesPhotoCount(memories)).toBe(402);
  });

  test("counts a photo in a birthday and a day memory once", () => {
    const memories = [
      memory({ id: "birthday-7-2024", numberOfItems: 1, items: [photo("a")] }),
      memory({ numberOfItems: 2, items: [photo("a"), photo("b")] }),
    ];
    expect(memoriesPhotoCount(memories)).toBe(2);
  });
});

describe("a photo in more than one memory", () => {
  const memories = [
    memory({ id: "birthday-7-2024", items: [photo("a")] }),
    memory({ id: "years_ago-2024", items: [photo("a"), photo("b")] }),
    memory({ id: "years_ago-2023", items: [photo("b")] }),
  ];

  test("plays once, in the first memory that has it", () => {
    expect(memoriesToFlatItems(memories).map(item => item.id)).toEqual(["a", "b"]);
  });

  test("shows once in the gallery, which drops a group left empty", () => {
    const groups = memoriesToPhotoGroups(memories);
    expect(groups.map(group => group.id)).toEqual(["birthday-7-2024", "years_ago-2024"]);
    expect(groups.map(group => group.items.map(item => item.id))).toEqual([["a"], ["b"]]);
  });
});

describe("memoriesAreCapped", () => {
  test("spots a memory that came back short", () => {
    expect(memoriesAreCapped([memory({ numberOfItems: 400, items: [photo("a")] })])).toBe(true);
  });

  test("stays quiet when every photo was sent", () => {
    expect(memoriesAreCapped([memory(), memory({ id: "years_ago-2021" })])).toBe(false);
  });
});
