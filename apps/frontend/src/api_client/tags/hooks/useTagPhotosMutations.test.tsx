import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { queryClient } from "../../api";
import { useRemovePhotosFromTagMutation } from "./useTagPhotosMutations";

const notified = vi.hoisted(() => vi.fn<(name: string, count: number) => void>());

vi.mock("../../../service/notifications", () => ({
  notification: { removePhotosFromTag: notified, saveFailed: () => {} },
}));
vi.mock("../../urls", () => ({ serverAddress: "" }));

let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  notified.mockReset();
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

async function remove(status: number) {
  vi.stubGlobal("fetch", async () => new Response("{}", { status, headers: { "Content-Type": "application/json" } }));
  let mutation: ReturnType<typeof useRemovePhotosFromTagMutation> | undefined;
  function Probe() {
    mutation = useRemovePhotosFromTagMutation();
    return null;
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>
    )
  );
  let failed = false;
  await act(async () => {
    await defined(mutation)
      .mutateAsync({ id: 7, name: "beach", photos: ["p"] })
      .catch(() => {
        failed = true;
      });
  });
  return failed;
}

describe("useRemovePhotosFromTagMutation", () => {
  it("is done when the tag was deleted elsewhere: the photo no longer has it", async () => {
    expect(await remove(404)).toBe(false);
    expect(notified).not.toHaveBeenCalled();
  });

  it("fails when the server refuses", async () => {
    expect(await remove(403)).toBe(true);
  });
});
