import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { PersonMergeSuggestionPerson } from "../schemas";
import { ResponseParseError } from "../util/parse";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";

const anna = {
  id: 3,
  name: "Anna",
  kind: "USER",
  face_count: 40,
  face_url: "/media/faces/3.jpg",
  sample_face_urls: ["/media/faces/3.jpg", "/media/faces/4.jpg"],
};
const cluster = {
  id: 9,
  name: "Unknown 9",
  kind: "CLUSTER",
  face_count: 6,
  face_url: "",
  sample_face_urls: [],
};

describe("person merge suggestions", () => {
  it("reads the suggested pairs for a filter and a limit", async () => {
    const { client, requests } = fakeServer({ results: [{ person: anna, other: cluster, similarity: 0.93 }] });
    expect(await endpoints.fetchPersonMergeSuggestions(client, { people: "unnamed", limit: 50 })).toEqual([
      { person: anna, other: cluster, similarity: 0.93 },
    ]);
    expect(defined(requests[0])).toMatchObject({
      url: `${API}/persons/merge-suggestions/?people=unnamed&limit=50`,
      method: "GET",
    });
  });

  it("asks without a query when no filter is given", async () => {
    const { client, requests } = fakeServer({ results: [] });
    expect(await endpoints.fetchPersonMergeSuggestions(client)).toEqual([]);
    expect(defined(requests[0]).url).toBe(`${API}/persons/merge-suggestions/`);
  });

  it("reads a person without a kind, a face or samples", () => {
    const bare = { id: 5, name: "Ben", face_count: 2 };
    expect(PersonMergeSuggestionPerson.parse(bare)).toEqual(bare);
    expect(PersonMergeSuggestionPerson.safeParse({ ...bare, sample_face_urls: null }).success).toBe(false);
  });

  it("refuses an answer without the similarity", async () => {
    const { client } = fakeServer({ results: [{ person: anna, other: cluster }] });
    await expect(endpoints.fetchPersonMergeSuggestions(client)).rejects.toBeInstanceOf(ResponseParseError);
  });

  it("dismisses a pair, sending both ids as numbers", async () => {
    const { client, requests } = fakeServer(null, 204);
    await endpoints.dismissPersonMergeSuggestion(client, "3", "9");
    expect(defined(requests[0])).toEqual({
      url: `${API}/persons/merge-suggestions/dismiss/`,
      method: "POST",
      body: { person: 3, other: 9 },
    });
  });
});
