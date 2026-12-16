import { act, renderHook, waitFor } from "@testing-library/react-native";
import { sessionTokens, storedTokens, tokenStorage } from "@/lib/tokenStorage";
import { useAccessToken } from "./use-access-token";

describe("the access token for image requests", () => {
  beforeEach(async () => {
    await tokenStorage.logOutTokens();
    await tokenStorage.setTokens("access-1", "refresh-A");
  });

  const mounted = async () => {
    const hook = renderHook(() => useAccessToken());
    await waitFor(() => expect(hook.result.current).toBe("access-1"));
    return hook;
  };

  it("hands out the token a background refresh stored", async () => {
    const { result } = await mounted();

    await act(async () => {
      await sessionTokens.setAccessTokenFor("refresh-A", "access-2");
    });

    await waitFor(() => expect(result.current).toBe("access-2"));
  });

  it("hands out the token a refresh by the sync drain stored", async () => {
    const { result } = await mounted();

    await act(async () => {
      await storedTokens.setAccessToken("access-3");
    });

    await waitFor(() => expect(result.current).toBe("access-3"));
  });

  it("hands out the new account's token after a sign-in and none after a logout", async () => {
    const { result } = await mounted();

    await act(async () => {
      await tokenStorage.setTokens("access-B", "refresh-B");
    });
    await waitFor(() => expect(result.current).toBe("access-B"));

    await act(async () => {
      await tokenStorage.logOutTokens();
    });
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("ends with the last of several refreshes stored back to back", async () => {
    const { result } = await mounted();

    await act(async () => {
      await Promise.all([
        tokenStorage.setAccessTokenFor("refresh-A", "access-2"),
        tokenStorage.setAccessTokenFor("refresh-A", "access-3"),
        tokenStorage.setAccessTokenFor("refresh-A", "access-4"),
      ]);
    });

    await waitFor(() => expect(result.current).toBe("access-4"));
  });

  it("stops reading the token once the screen is gone", async () => {
    const { unmount } = await mounted();
    unmount();
    const reads = jest.spyOn(tokenStorage, "getAccessToken");

    await act(async () => {
      await tokenStorage.setAccessTokenFor("refresh-A", "access-2");
    });

    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
  });
});
