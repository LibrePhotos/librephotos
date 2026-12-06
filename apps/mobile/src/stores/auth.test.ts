import { SignInOvertakenError, useAuthStore } from "@/stores/auth";
import { endSession, sessionEndedByServer, startSession } from "@/features/auth/session";

jest.mock("@/features/auth/session", () => {
  const actual: typeof import("@/features/auth/session") = jest.requireActual("@/features/auth/session");
  return {
    userIdOf: actual.userIdOf,
    startSession: jest.fn(async () => true),
    endSession: jest.fn(async () => ({ told: true, finished: "done" })),
    sessionEndedByServer: jest.fn(async () => "signedOut"),
  };
});

/** An unsigned access token whose payload is `claims`, base64url without padding (as JWTs are). */
function token(claims: object): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `e30.${payload}.sig`;
}

/** The user id the store derives from logging in with `access`. */
async function userIdAfterLogin(access: string): Promise<number | null> {
  await useAuthStore.getState().onLoggedIn(access, "refresh");
  return useAuthStore.getState().userId;
}

describe("auth store: user id from the access token", () => {
  afterEach(() => {
    useAuthStore.setState({ status: "unknown", userId: null });
  });

  it("reads a numeric string user_id (simplejwt >= 5.5) and a number (older servers)", async () => {
    expect(await userIdAfterLogin(token({ user_id: "7" }))).toBe(7);
    expect(await userIdAfterLogin(token({ user_id: 7 }))).toBe(7);
  });

  it("gives null, not NaN, for a user_id that is not a number", async () => {
    expect(await userIdAfterLogin(token({ user_id: "abc" }))).toBeNull();
    expect(await userIdAfterLogin(token({ user_id: "7.5" }))).toBeNull();
    expect(await userIdAfterLogin(token({ sub: "7" }))).toBeNull();
  });

  describe("with a strict base64 decoder", () => {
    const realAtob = globalThis.atob;
    beforeEach(() => {
      // Node's atob forgives missing padding; a spec-strict decoder (base64
      // polyfills, some JS engines) rejects input whose length is not a multiple
      // of 4. JWT segments are unpadded, so the payload must be padded first.
      globalThis.atob = (input: string) => {
        if (input.length % 4 !== 0) throw new Error("InvalidCharacterError: bad padding");
        return realAtob(input);
      };
    });
    afterEach(() => {
      globalThis.atob = realAtob;
    });

    it("pads the payload before decoding it", async () => {
      const access = token({ user_id: 7 });
      expect(access.split(".")[1].length % 4).not.toBe(0); // the payload needs padding
      expect(await userIdAfterLogin(access)).toBe(7);
    });
  });
});

describe("auth store: the local data follows the session", () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    useAuthStore.setState({ status: "unknown", userId: null });
  });

  it("signs in only once the local data belongs to the new account", async () => {
    let statusDuringReset: string | null = null;
    jest.mocked(startSession).mockImplementationOnce(async () => {
      statusDuringReset = useAuthStore.getState().status;
      return true;
    });

    await useAuthStore.getState().onLoggedIn(token({ user_id: 7 }), "refresh");

    expect(startSession).toHaveBeenCalledTimes(1);
    expect(statusDuringReset).toBe("unknown");
    expect(useAuthStore.getState()).toMatchObject({ status: "authenticated", userId: 7 });
  });

  it("logs out only once the local data is wiped", async () => {
    useAuthStore.setState({ status: "authenticated", userId: 7 });
    let statusDuringWipe: string | null = null;
    jest.mocked(endSession).mockImplementationOnce(async () => {
      statusDuringWipe = useAuthStore.getState().status;
      return { told: false, finished: "done" };
    });

    expect(await useAuthStore.getState().logOut(async () => false)).toEqual({ told: false, finished: "done" });

    expect(statusDuringWipe).toBe("authenticated");
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", userId: null });
  });

  it("stops syncing, and keeps the data, when the server ends the session", () => {
    useAuthStore.setState({ status: "authenticated", userId: 7 });

    useAuthStore.getState().onLoggedOut();

    expect(sessionEndedByServer).toHaveBeenCalledTimes(1);
    expect(endSession).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("does not sign in when a logout overtook the sign-in", async () => {
    jest.mocked(startSession).mockResolvedValueOnce(false);

    await expect(useAuthStore.getState().onLoggedIn(token({ user_id: 7 }), "refresh")).rejects.toBeInstanceOf(
      SignInOvertakenError
    );
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("ends up signed out even when the logout throws", async () => {
    useAuthStore.setState({ status: "authenticated", userId: 7 });
    jest.mocked(endSession).mockRejectedValueOnce(new Error("database closed"));

    await expect(useAuthStore.getState().logOut(async () => true)).rejects.toThrow("database closed");
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataLeftBehind" });
  });

  it("promises a retry only when the logout is still marked", async () => {
    useAuthStore.setState({ status: "authenticated", userId: 7 });
    jest.mocked(endSession).mockResolvedValueOnce({ told: true, finished: "retrying" });
    await useAuthStore.getState().logOut(async () => true);
    expect(useAuthStore.getState().notice).toBe("dataNotRemoved");

    useAuthStore.setState({ status: "authenticated", userId: 7 });
    jest.mocked(endSession).mockResolvedValueOnce({ told: true, finished: "stranded" });
    await useAuthStore.getState().logOut(async () => true);
    expect(useAuthStore.getState().notice).toBe("dataLeftBehind");
  });

  it("stops syncing when the server refuses the refresh of a background task, before any status is known", () => {
    useAuthStore.setState({ status: "unknown", userId: null });

    useAuthStore.getState().onLoggedOut();

    expect(sessionEndedByServer).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("ignores a stale 401 that arrives while nobody is signed in", () => {
    useAuthStore.setState({ status: "unauthenticated", userId: null });

    useAuthStore.getState().onLoggedOut();

    expect(sessionEndedByServer).not.toHaveBeenCalled();
  });
});
