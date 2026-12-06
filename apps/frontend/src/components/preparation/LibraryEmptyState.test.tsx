import type { LibraryPreparation } from "@librephotos/api-client";
import React from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { LibraryEmptyState } from "./LibraryEmptyState";

const stubs = vi.hoisted(() => ({ preparation: undefined as LibraryPreparation | undefined, photos: 0 }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("../../api_client/jobs/hooks", () => ({
  useLibraryPreparationQuery: () => ({ data: stubs.preparation, isLoading: false, failureCount: 0 }),
  useScanPhotosMutation: () => ({ mutate: () => {}, isPending: false }),
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { scan_directory: "/photos", photo_count: stubs.photos } }),
}));

const things = <LibraryEmptyState title="No things detected" description="Found automatically." />;
const scan = (state: LibraryPreparation["scan"]["state"]): LibraryPreparation => ({
  scan: { state, current: 0, target: 0, last_finished_job: state === "idle" ? "a" : null },
  folder_problem: null,
  recognition: { state: "ready", current: 0, target: 0 },
  download: null,
});

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  document.body.innerHTML = "";
  stubs.photos = 0;
});

describe("LibraryEmptyState", () => {
  it("asks to come back while the first scan runs", async () => {
    stubs.preparation = scan("running");
    const { container } = await renderInMantine(things);
    expect(container.textContent).toContain("Looking for your photos");
    expect(container.textContent).toContain("Come back to this page when it is done.");
    expect(container.textContent).not.toContain("No things detected");
  });

  it("is the page's own empty state once the library was read", async () => {
    stubs.preparation = scan("idle");
    stubs.photos = 8;
    const { container } = await renderInMantine(things);
    expect(container.textContent).toContain("No things detected");
  });
});
