import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "@librephotos/api-client/core";
import type { LibraryFile } from "./api";

const asked = vi.hoisted(() => [] as string[]);

vi.mock("../edits/photoEdits", () => ({ favoriteMinRating: async () => 4 }));
vi.mock("../server/session", () => ({ client: {}, onSessionChange: () => () => undefined, signedInUser: () => 2 }));
vi.mock("./api", () => ({}));
vi.mock("@librephotos/api-client/core", async importOriginal => ({
  ...(await importOriginal<typeof import("@librephotos/api-client/core")>()),
  endpoints: {
    uploadExists: async (_api: unknown, md5: string, userId: number) => {
      asked.push(`${md5}${userId}`);
      if (md5.startsWith("e")) throw new Error("offline");
      return md5.startsWith("a") ? { exists: true, photo_id: `id-${md5.slice(0, 1)}` } : { exists: false };
    },
  },
}));

const { serverPhotoIds } = await import("./serverApi");

const file = (name: string, md5: string | null) => ({ id: name, name, md5 }) as Pick<LibraryFile, "id" | "name" | "md5">;

describe("serverPhotoIds", () => {
  it("asks the server for each hashed picture with the given account, and counts the ones it does not know", async () => {
    const files = [file("a1", "a".repeat(32)), file("a2", "a".repeat(32)), file("b", "b".repeat(32)), file("c", null)];
    const result = await serverPhotoIds(files as LibraryFile[], {} as ApiClient, 2);
    expect(result).toEqual({ ids: ["id-a"], missing: 2 });
    expect(asked.every(h => h.endsWith("2"))).toBe(true);
  });

  it("fails when no picture could be looked up", async () => {
    await expect(serverPhotoIds([file("e", "e".repeat(32))] as LibraryFile[], {} as ApiClient, 2)).rejects.toThrow("offline");
  });
});
