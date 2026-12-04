import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { prefetchThumb } from "../thumb-prefetch";

type Answer = { status: number; headers: Record<string, string>; mimeType: string | null };

const mockFiles = new Set<string>();
let mockAnswer: Answer;

jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  getInfoAsync: (path: string) =>
    Promise.resolve(mockFiles.has(path) ? { exists: true, isDirectory: false, size: 100 } : { exists: false }),
  makeDirectoryAsync: () => Promise.resolve(),
  deleteAsync: (path: string) => {
    mockFiles.delete(path);
    return Promise.resolve();
  },
  createDownloadResumable: (_url: string, dest: string) => ({
    downloadAsync: () => {
      mockFiles.add(dest);
      return Promise.resolve({ ...mockAnswer, uri: dest });
    },
    cancelAsync: () => Promise.resolve(),
  }),
}));

const FILE = "file:///cache/thumbs/p1.jpg";
const typed = (header: string, type: string): Answer => ({ status: 200, headers: { [header]: type }, mimeType: null });

describe("the answer to a thumbnail request", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    mockFiles.clear();
  });
  afterEach(() => t.close());

  async function prefetch(answer: Answer) {
    mockAnswer = answer;
    const args = { photoId: "p1", imageHash: "h1", serverAddress: "https://photos.example", accessToken: "t" };
    const uri = await prefetchThumb(t.db, args);
    const rows = await t.db.all<{ file_path: string }>(sql`SELECT file_path FROM thumb_cache`);
    return { uri, recorded: rows.map((row) => row.file_path), files: [...mockFiles] };
  }

  it.each([
    ["an image", typed("Content-Type", "image/webp")],
    ["an image over HTTP/2", typed("content-type", "image/jpg")],
    ["a video's clip", typed("Content-Type", "video/mp4")],
    ["a type only the platform names", { status: 200, headers: {}, mimeType: "image/jpeg" }],
  ])("keeps %s", async (_name, answer) => {
    expect(await prefetch(answer)).toEqual({ uri: FILE, recorded: [FILE], files: [FILE] });
  });

  it.each([
    ["a portal's page", typed("Content-Type", "text/html; charset=utf-8")],
    ["an answer without a type", { status: 200, headers: {}, mimeType: null }],
    ["an error", { status: 404, headers: { "Content-Type": "image/png" }, mimeType: null }],
  ])("keeps nothing of %s, so the next run asks again", async (_name, answer) => {
    expect(await prefetch(answer)).toEqual({ uri: null, recorded: [], files: [] });
  });
});
