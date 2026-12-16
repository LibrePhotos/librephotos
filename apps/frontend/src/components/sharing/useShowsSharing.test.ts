import { beforeEach, expect, it, vi } from "vitest";
import { useShowsSharing } from "./useShowsSharing";

type Details = { data?: { shows_sharing?: boolean }; isPending: boolean };

const stubs = vi.hoisted((): { details: Details } => ({ details: { isPending: true } }));

vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => stubs.details,
}));

const openAt = (href: string) => vi.stubGlobal("location", new URL(href));

beforeEach(() => {
  vi.unstubAllGlobals();
  openAt("http://127.0.0.1:8000/");
});

it("does what the server says", () => {
  stubs.details = { data: { shows_sharing: false }, isPending: false };
  expect(useShowsSharing()).toBe(false);
  stubs.details = { data: { shows_sharing: true }, isPending: false };
  expect(useShowsSharing()).toBe(true);
});

it("shows sharing with a server that does not say", () => {
  stubs.details = { data: {}, isPending: false };
  expect(useShowsSharing()).toBe(true);
});

it("waits for the answer only at an address of this computer", () => {
  stubs.details = { isPending: true };
  expect(useShowsSharing()).toBe(false);
  openAt("https://photos.example/");
  expect(useShowsSharing()).toBe(true);
});

it("shows sharing when the profile cannot be loaded", () => {
  stubs.details = { isPending: false };
  expect(useShowsSharing()).toBe(true);
});
