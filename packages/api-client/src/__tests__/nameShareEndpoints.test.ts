import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { faceKeys } from "../hooks";
import { NameShare } from "../schemas";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";
const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Berger" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "Okafor" };
const given = {
  id: 3,
  owner: ANNA,
  recipient: BEN,
  everyone: false,
  groups: [{ id: 5, name: "Family" }],
  created_at: "2026-12-20T10:00:00Z",
};

describe("name shares", () => {
  it("lists what I give and what I get, whose names stay out of the recipient's row", async () => {
    const received = { ...given, id: 4, owner: BEN, recipient: ANNA, everyone: null, groups: null };
    const { client, requests } = fakeServer({ results: [given, received], next: null });
    const shares = await endpoints.fetchNameShares(client);
    expect(defined(requests[0]).url).toBe(`${API}/name-shares/`);
    expect(shares.map(share => share.groups)).toEqual([[{ id: 5, name: "Family" }], null]);
  });

  it("starts, changes and ends a share", async () => {
    const created = fakeServer(given, 201);
    await endpoints.createNameShare(created.client, 2, { everyone: false, group_ids: [5] });
    expect(created.requests).toEqual([
      { url: `${API}/name-shares/`, method: "POST", body: { recipient_id: 2, everyone: false, group_ids: [5] } },
    ]);

    const changed = fakeServer({ ...given, everyone: true, groups: [] });
    const share = await endpoints.updateNameShare(changed.client, 3, { everyone: true, group_ids: [] });
    expect(share.everyone).toBe(true);
    expect(changed.requests).toEqual([
      { url: `${API}/name-shares/3/`, method: "PATCH", body: { everyone: true, group_ids: [] } },
    ]);

    const ended = fakeServer(null, 204);
    await endpoints.deleteNameShare(ended.client, 3);
    expect(defined(ended.requests[0])).toMatchObject({ url: `${API}/name-shares/3/`, method: "DELETE" });
  });

  it("refuses a row without its owner", () => {
    expect(NameShare.safeParse({ ...given, owner: undefined }).success).toBe(false);
  });
});

describe("suggested names", () => {
  const gerda = { id: 41, name: "Gerda", from: ANNA, face_count: 6, existing_person: null };

  it("reads who could be on my photos, and who I already have by that name", async () => {
    const anna = { ...gerda, id: 42, name: "Anna", existing_person: { id: 9, name: "anna" } };
    const { client, requests } = fakeServer({ results: [gerda, anna] });
    const suggestions = await endpoints.fetchNameSuggestions(client, {
      analysisMethod: "clustering",
      minConfidence: 0.7,
    });
    expect(defined(requests[0]).url).toBe(
      `${API}/faces/name-suggestions/?analysis_method=clustering&min_confidence=0.7`
    );
    expect(suggestions.map(suggestion => suggestion.existing_person?.id)).toEqual([undefined, 9]);
  });

  it("asks for a suggested name's faces instead of a person's", async () => {
    const page = { count: 0, next: null, previous: null, results: [] };
    const { client, requests } = fakeServer(page);
    await endpoints.fetchFaces(client, { suggestedName: 41, page: 2, inferred: true, orderBy: "date" });
    expect(defined(requests[0]).url).toBe(`${API}/faces/?suggested_name=41&page=2&inferred=true&order_by=date`);
  });

  it("answers yes to some faces, to all, under another name or as someone I have", async () => {
    const { client, requests } = fakeServer({ person: { id: 12, name: "Gerda" }, face_ids: [7, 8], previous: [] });
    const accepted = await endpoints.acceptNameSuggestion(client, 41, { faceIds: [7, 8], name: "Gerda" });
    await endpoints.acceptNameSuggestion(client, 41, { name: "Gerda" });
    await endpoints.acceptNameSuggestion(client, 41, { name: "Oma" });
    await endpoints.acceptNameSuggestion(client, 41, {
      faceIds: [7],
      personId: 9,
      analysisMethod: "classification",
      minConfidence: 0.5,
    });
    expect(accepted.person.name).toBe("Gerda");
    expect(defined(requests[0])).toMatchObject({ url: `${API}/faces/name-suggestions/41/accept/`, method: "POST" });
    expect(requests.map(request => request.body)).toEqual([
      { face_ids: [7, 8], name: "Gerda" },
      { name: "Gerda" },
      { name: "Oma" },
      { face_ids: [7], person_id: 9, analysis_method: "classification", min_confidence: 0.5 },
    ]);
  });

  it("answers no, and takes the no back", async () => {
    const { client, requests } = fakeServer({ face_ids: [7] });
    expect((await endpoints.rejectNameSuggestion(client, 41, { faceIds: [7], minConfidence: 0.5 })).face_ids).toEqual([
      7,
    ]);
    await endpoints.restoreNameSuggestion(client, 41, [7]);
    expect(requests).toEqual([
      { url: `${API}/faces/name-suggestions/41/reject/`, method: "POST", body: { face_ids: [7], min_confidence: 0.5 } },
      { url: `${API}/faces/name-suggestions/41/restore/`, method: "POST", body: { face_ids: [7] } },
    ]);
  });

  it("keys a suggested name's faces apart from a person's", () => {
    const page = { page: 1, inferred: true, orderBy: "confidence" } as const;
    expect(hashKey(faceKeys.personFacePage({ ...page, suggestedName: 41 }))).not.toBe(
      hashKey(faceKeys.personFacePage({ ...page, person: 41 }))
    );
  });
});
