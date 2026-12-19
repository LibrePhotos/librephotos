import { beforeEach, describe, expect, it } from "vitest";
import { albumOfBook, rememberBookAlbum } from "./bookAlbum";

beforeEach(() => {
  localStorage.clear();
});

describe("bookAlbum", () => {
  it("knows nothing about a book it was never told about", () => {
    expect(albumOfBook("b1")).toBeNull();
  });

  it("gives back the album a book was made from", () => {
    rememberBookAlbum("b1", "7");
    rememberBookAlbum("b2", "9");

    expect(albumOfBook("b1")).toBe("7");
    expect(albumOfBook("b2")).toBe("9");
  });

  it("keeps the newest album when a book is remembered twice", () => {
    rememberBookAlbum("b1", "7");
    rememberBookAlbum("b1", "8");

    expect(albumOfBook("b1")).toBe("8");
  });

  it("forgets the oldest books after two hundred", () => {
    for (let i = 0; i < 201; i += 1) rememberBookAlbum(`b${i}`, String(i));

    expect(albumOfBook("b0")).toBeNull();
    expect(albumOfBook("b200")).toBe("200");
  });

  it("ignores stored text of the wrong shape", () => {
    localStorage.setItem("lp:photoBooks.albums.v1", JSON.stringify({ b1: "7" }));

    expect(albumOfBook("b1")).toBeNull();
  });
});
