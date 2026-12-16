import type { PhotoPerson } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "../../api_client/albums/hooks/useFetchPeopleAlbumsQuery";
import i18n from "../../i18n";
import { SlideshowPeopleAges } from "./SlideshowPeopleAges";

const stubs = vi.hoisted(() => ({
  people: [] as Person[] | undefined,
  asked: 0,
}));

vi.mock("../../api_client/albums/hooks", () => ({
  useFetchPeopleAlbumsQuery: () => {
    stubs.asked += 1;
    return { data: stubs.people };
  },
}));

const person = (id: string, name: string, birth_date: string | null): Person => ({
  id,
  name,
  video: false,
  face_count: 3,
  face_photo_url: "",
  face_url: "",
  group_ids: [],
  birth_date,
  hidden: false,
});

const face = (face_id: number, name: string): PhotoPerson => ({
  name,
  type: "user",
  probability: 1,
  location: { top: 0, bottom: 10, left: 0, right: 10 },
  face_url: `/face${face_id}.jpg`,
  face_id,
});

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  document.body.innerHTML = "";
  stubs.asked = 0;
  stubs.people = [person("1", "Emma", "2019-05-03"), person("2", "Jonas", null), person("3", "Mia", "2022-03-10")];
});

async function renderOverlay(
  people: PhotoPerson[],
  { showing = true, isPublic = false, exif_timestamp = "2022-07-20T14:00:00Z" as string | null } = {}
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<SlideshowPeopleAges showing={showing} isPublic={isPublic} photo={{ people, exif_timestamp }} />);
  });
  return container;
}

describe("SlideshowPeopleAges (#3036)", () => {
  it("shows each person with a birth date and their age on the photo", async () => {
    const container = await renderOverlay([face(1, "Emma"), face(2, "Jonas"), face(3, "Mia")]);

    const lines = [...container.querySelectorAll("span")].map(line => line.textContent);
    expect(lines).toEqual(["Emma · Age 3", "Mia · 4 months"]);
  });

  it("names a person with two faces on the photo once", async () => {
    const container = await renderOverlay([face(1, "Emma"), face(2, "Emma")]);

    expect(container.querySelectorAll("span")).toHaveLength(1);
  });

  it("shows nothing when nobody on the photo has an age", async () => {
    const container = await renderOverlay([face(2, "Jonas"), face(4, "")]);

    expect(container.textContent).toBe("");
  });

  it("shows nothing for a photo older than the birth or without a date", async () => {
    const before = await renderOverlay([face(1, "Emma")], { exif_timestamp: "2018-01-01T10:00:00Z" });
    expect(before.textContent).toBe("");

    const undated = await renderOverlay([face(1, "Emma")], { exif_timestamp: null });
    expect(undated.textContent).toBe("");
  });

  it("shows nothing and asks for no people outside a slideshow or on a public page", async () => {
    const stopped = await renderOverlay([face(1, "Emma")], { showing: false });
    const shared = await renderOverlay([face(1, "Emma")], { isPublic: true });

    expect(stopped.textContent).toBe("");
    expect(shared.textContent).toBe("");
    expect(stubs.asked).toBe(0);
  });

  it("shows nothing while the people are still loading", async () => {
    stubs.people = undefined;
    const container = await renderOverlay([face(1, "Emma")]);

    expect(container.textContent).toBe("");
  });
});
