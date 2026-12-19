/**
 * The first-time-setup query was keyed `[["isFirstTimeSetup"]]` (the key array wrapped in another
 * array) while sign-up invalidated `["isFirstTimeSetup"]`, which does not match it. After the first
 * admin signed up, the login page kept the cached "first time setup" answer for the whole stale time.
 */
import { userKeys } from "@librephotos/api-client";
import { QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { queryClient } from "../../api";
import { useDeleteUserMutation } from "../../user/hooks/useDeleteUserMutation";
import { useIsFirstTimeSetupQuery } from "./useIsFirstTimeSetupQuery";
import { useSignUpMutation } from "./useSignUpMutation";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  delete: vi.fn<(endpoint: string) => Promise<unknown>>(),
}));

vi.mock("../../api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api")>()),
  apiClient: {
    get: (...args: Parameters<typeof stubs.get>) => stubs.get(...args),
    post: (...args: Parameters<typeof stubs.post>) => stubs.post(...args),
    delete: (...args: Parameters<typeof stubs.delete>) => stubs.delete(...args),
  },
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });

const NEW_PERSON = { username: "mara", password: "x", email: "", first_name: "", last_name: "" };

let mutations:
  { signUp: ReturnType<typeof useSignUpMutation>; remove: ReturnType<typeof useDeleteUserMutation> } | undefined;

describe("useSignUpMutation", () => {
  it("refreshes the first-time-setup answer", async () => {
    stubs.get
      .mockResolvedValueOnce({ isFirstTimeSetup: true, installation: "server" })
      .mockResolvedValue({ isFirstTimeSetup: false, installation: "server" });
    stubs.post.mockResolvedValue({ username: "admin", email: "", first_name: "", last_name: "" });

    let firstTimeSetup: boolean | undefined;
    let signUp: ReturnType<typeof useSignUpMutation> | undefined;
    function Probe() {
      firstTimeSetup = useIsFirstTimeSetupQuery().data;
      signUp = useSignUpMutation();
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>
      );
    });
    await settle();
    expect(firstTimeSetup).toBe(true);

    await act(async () => {
      await defined(signUp).mutateAsync({ username: "admin", password: "x", email: "", first_name: "", last_name: "" });
    });
    await settle();

    expect(firstTimeSetup).toBe(false);
    await act(async () => root.unmount());
    queryClient.clear();
  });

  it.each([
    ["added", () => defined(mutations).signUp.mutateAsync(NEW_PERSON)],
    ["deleted", () => defined(mutations).remove.mutateAsync(2)],
  ])("asks for your own details again once a person was %s", async (_what, change) => {
    stubs.post.mockResolvedValue({ username: "mara", email: "", first_name: "", last_name: "" });
    stubs.delete.mockResolvedValue({});
    queryClient.setQueryData(userKeys.selfDetails(), { shows_sharing: false });
    function Probe() {
      mutations = { signUp: useSignUpMutation(), remove: useDeleteUserMutation() };
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe />
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await change();
    });
    expect(queryClient.getQueryState(userKeys.selfDetails())?.isInvalidated).toBe(true);
    await act(async () => root.unmount());
    queryClient.clear();
  });
});
