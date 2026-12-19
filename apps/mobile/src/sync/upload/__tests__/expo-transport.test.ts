import { createHash } from "node:crypto";
import { ForeignAnswerError, isForeignAnswer, isNetworkFailure, isOutage } from "@librephotos/api-client";
import { createExpoUploadTransport, UPLOAD_CHUNK_BYTES } from "../expo-transport";
import { HttpError, uploadIsStale, type UploadFileInput, type UploadResume } from "../transport";

type Sent = { url: string; uri: string; bytes: Uint8Array; headers: Record<string, string>; parameters: Record<string, string> };
type Answer = { status: number; body: string };
type UploadOptions = { headers: Record<string, string>; parameters: Record<string, string> };

const mockDisk = {
  files: new Map<string, Uint8Array>(),
  modified: new Map<string, number>(),
  sent: [] as Sent[],
  opened: [] as string[],
  answer: (_req: Sent): Answer => ({ status: 500, body: "" }),
  afterRead: (): void => undefined,
};

jest.mock("expo-file-system", () => ({
  FileMode: { ReadOnly: "r" },
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join("/");
    }
    get exists() {
      return mockDisk.files.has(this.uri);
    }
    get size() {
      return mockDisk.files.get(this.uri)?.length ?? 0;
    }
    get modificationTime() {
      return mockDisk.modified.get(this.uri) ?? null;
    }
    create() {
      mockDisk.files.set(this.uri, new Uint8Array(0));
    }
    write(bytes: Uint8Array) {
      mockDisk.files.set(this.uri, bytes.slice());
    }
    delete() {
      mockDisk.files.delete(this.uri);
    }
    open(mode?: string) {
      mockDisk.opened.push(`${this.uri} ${mode ?? "rw"}`);
      const bytes = mockDisk.files.get(this.uri) ?? new Uint8Array(0);
      return {
        offset: 0,
        readBytes(length: number) {
          const chunk = bytes.subarray(this.offset, this.offset + length);
          this.offset += chunk.length;
          mockDisk.afterRead();
          return chunk;
        },
        close() {
          return undefined;
        },
      };
    }
  },
}));

jest.mock("expo-file-system/legacy", () => ({
  FileSystemSessionType: { BACKGROUND: 1 },
  FileSystemUploadType: { MULTIPART: 1 },
  createUploadTask: (
    url: string,
    uri: string,
    options: UploadOptions,
    progress?: (p: { totalBytesSent: number; totalBytesExpectedToSend: number }) => void
  ) => ({
    uploadAsync: async () => {
      const bytes = (mockDisk.files.get(uri) ?? new Uint8Array(0)).slice();
      mockDisk.files.set(`file:///cache/uploads/${uri.split("/").pop() ?? ""}`, bytes);
      const req = { url, uri, bytes, headers: options.headers, parameters: options.parameters };
      mockDisk.sent.push(req);
      progress?.({ totalBytesSent: bytes.length, totalBytesExpectedToSend: bytes.length });
      return mockDisk.answer(req);
    },
    cancelAsync: () => Promise.resolve(),
  }),
}));

jest.mock("expo-media-library/legacy", () => ({
  getAssetInfoAsync: () => Promise.reject(new Error("not used")),
}));

class FakeServer {
  uploads = new Map<string, { bytes: Uint8Array; expired: boolean }>();
  next = 0;
  dropAnswers = 0;

  handle = (req: Sent): Answer => {
    const range = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers["Content-Range"] ?? "");
    if (!range) return { status: 400, body: '{"detail": "Error in request headers"}' };
    const start = Number(range[1]);
    if (Number(range[2]) - start + 1 !== req.bytes.length) return { status: 400, body: `{"detail": "File size doesn't match headers"}` };
    let id = req.parameters.upload_id;
    if (!id) {
      id = `u${++this.next}`;
      this.uploads.set(id, { bytes: new Uint8Array(0), expired: false });
    }
    const upload = this.uploads.get(id);
    if (!upload) return { status: 404, body: '{"detail": "Not found."}' };
    if (upload.expired) return { status: 410, body: '{"detail": "Upload has expired"}' };
    if (upload.bytes.length !== start) {
      return { status: 400, body: JSON.stringify({ detail: "Offsets do not match", offset: upload.bytes.length }) };
    }
    const joined = new Uint8Array(upload.bytes.length + req.bytes.length);
    joined.set(upload.bytes);
    joined.set(req.bytes, upload.bytes.length);
    upload.bytes = joined;
    if (this.dropAnswers > 0) {
      this.dropAnswers -= 1;
      throw new Error("the connection dropped");
    }
    return { status: 200, body: JSON.stringify({ upload_id: id, offset: upload.bytes.length }) };
  };

  md5(id: string): string {
    return createHash("md5")
      .update(this.uploads.get(id)?.bytes ?? new Uint8Array(0))
      .digest("hex");
  }
}

const SOURCE = "file:///photos/IMG_1.MOV";

function fileOf(size: number): Uint8Array {
  return Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) % 251);
}

function md5Of(bytes: Uint8Array): string {
  return createHash("md5").update(bytes).digest("hex");
}

function transport() {
  return createExpoUploadTransport({ serverAddress: () => "https://photos.test", getAccessToken: () => Promise.resolve("t") });
}

function input(extra: Partial<UploadFileInput> = {}): UploadFileInput {
  return { assetId: "A/1", uri: SOURCE, filename: "IMG_1.MOV", type: "video", hash: "h1", userId: 1, ...extra };
}

let server: FakeServer;

beforeEach(() => {
  server = new FakeServer();
  mockDisk.files.clear();
  mockDisk.modified.clear();
  mockDisk.sent = [];
  mockDisk.opened = [];
  mockDisk.answer = (req) => server.handle(req);
  mockDisk.afterRead = () => undefined;
});

function place(bytes: Uint8Array): void {
  mockDisk.files.set(SOURCE, bytes);
  mockDisk.modified.set(SOURCE, 1000);
}

describe("expo upload transport", () => {
  it("sends a file in parts under the proxy's 1 MB default", async () => {
    const bytes = fileOf(2_500_000);
    place(bytes);
    const saved: UploadResume[] = [];

    const result = await transport().uploadFile(
      input({ onChunk: (s) => Promise.resolve(void saved.push(s)) })
    );

    expect(mockDisk.sent.map((s) => s.bytes.length)).toEqual([1_000_000, 1_000_000, 500_000]);
    expect(Math.max(...mockDisk.sent.map((s) => s.bytes.length))).toBeLessThanOrEqual(UPLOAD_CHUNK_BYTES);
    expect(mockDisk.sent.map((s) => s.headers["Content-Range"])).toEqual([
      "bytes 0-999999/2500000",
      "bytes 1000000-1999999/2500000",
      "bytes 2000000-2499999/2500000",
    ]);
    expect(mockDisk.sent.map((s) => s.parameters.upload_id)).toEqual([undefined, "u1", "u1"]);
    expect(saved).toEqual([
      { uploadId: "u1", offset: 1_000_000 },
      { uploadId: "u1", offset: 2_000_000 },
      { uploadId: "u1", offset: 2_500_000 },
    ]);
    expect(result).toEqual({ uploadId: "u1", md5: md5Of(bytes) });
    expect(server.md5("u1")).toBe(md5Of(bytes));
    expect([...mockDisk.files.keys()]).toEqual([SOURCE]);
  });

  it("reads the photo without asking to write it, which Android refuses for another app's photo", async () => {
    place(fileOf(10));
    await transport().uploadFile(input());
    expect(mockDisk.opened).toEqual([`${SOURCE} r`]);
  });

  it("resumes from the stored offset and still checksums the whole file", async () => {
    const bytes = fileOf(2_500_000);
    place(bytes);
    server.uploads.set("u7", { bytes: bytes.slice(0, 2_000_000), expired: false });

    const result = await transport().uploadFile(input({ resume: { uploadId: "u7", offset: 2_000_000 } }));

    expect(mockDisk.sent.map((s) => s.headers["Content-Range"])).toEqual(["bytes 2000000-2499999/2500000"]);
    expect(result).toEqual({ uploadId: "u7", md5: md5Of(bytes) });
    expect(server.md5("u7")).toBe(md5Of(bytes));
  });

  it("continues from the server's offset when an answer was lost", async () => {
    const bytes = fileOf(2_500_000);
    place(bytes);
    server.uploads.set("u7", { bytes: bytes.slice(0, 2_000_000), expired: false });

    const result = await transport().uploadFile(input({ resume: { uploadId: "u7", offset: 1_000_000 } }));

    expect(mockDisk.sent.map((s) => s.headers["Content-Range"])).toEqual([
      "bytes 1000000-1999999/2500000",
      "bytes 2000000-2499999/2500000",
    ]);
    expect(result.md5).toBe(md5Of(bytes));
    expect(server.md5("u7")).toBe(md5Of(bytes));
  });

  it.each([
    ["expired", (s: FakeServer) => s.uploads.set("u7", { bytes: Uint8Array.of(1, 2, 3), expired: true })],
    ["unknown", () => undefined],
  ])("starts a new upload when the stored one is %s", async (_label, prepare) => {
    const bytes = fileOf(1_200_000);
    place(bytes);
    prepare(server);

    const result = await transport().uploadFile(input({ resume: { uploadId: "u7", offset: 3 } }));

    expect(mockDisk.sent.map((s) => s.parameters.upload_id)).toEqual(["u7", undefined, "u1"]);
    expect(result).toEqual({ uploadId: "u1", md5: md5Of(bytes) });
  });

  it("names a 413 from the proxy and sends nothing more", async () => {
    place(fileOf(2_500_000));
    mockDisk.answer = () => ({
      status: 413,
      body: "<html><head><title>413 Request Entity Too Large</title></head><body>nginx</body></html>",
    });

    const error = await transport().uploadFile(input()).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 413 });
    expect(String(error)).toContain("too large");
    expect(String(error)).not.toContain("<html>");
    expect(mockDisk.sent).toHaveLength(1);
    expect([...mockDisk.files.keys()]).toEqual([SOURCE]);
  });

  it("removes the part file and the staged copy a killed run left behind", async () => {
    const bytes = fileOf(1_500_000);
    place(bytes);
    mockDisk.files.set("file:///cache/upload-A_1.part", fileOf(7));
    mockDisk.files.set("file:///cache/uploads/upload-A_1.part", fileOf(7));

    const result = await transport().uploadFile(input());

    expect(result).toEqual({ uploadId: "u1", md5: md5Of(bytes) });
    expect([...mockDisk.files.keys()]).toEqual([SOURCE]);
  });

  it("keeps the stored offset when a part's answer is lost", async () => {
    place(fileOf(2_500_000));
    server.dropAnswers = 1;
    const saved: UploadResume[] = [];

    const error = await failureOf(transport().uploadFile(input({ onChunk: (s) => Promise.resolve(void saved.push(s)) })));
    expect(String(error)).toContain("the connection dropped");
    expect(isNetworkFailure(error)).toBe(true);
    expect(saved).toEqual([]);
    expect(server.uploads.get("u1")?.bytes).toHaveLength(1_000_000);
  });

  it("refuses to finish when the file changed during the upload", async () => {
    place(fileOf(1_500_000));
    mockDisk.afterRead = () => mockDisk.modified.set(SOURCE, 2000);

    await expect(transport().uploadFile(input())).rejects.toThrow("the file changed while it was being uploaded");
  });

  it("does not checksum again when the caller measured the bytes", async () => {
    place(fileOf(1_500_000));

    const result = await transport().uploadFile(input({ md5: "known" }));

    expect(result).toEqual({ uploadId: "u1", md5: "known" });
  });

  it("refuses an empty file without sending it", async () => {
    place(new Uint8Array(0));

    await expect(transport().uploadFile(input())).rejects.toThrow("the file is empty");
    expect(mockDisk.sent).toHaveLength(0);
  });
});

const PORTAL = "<html><body>Sign in to the hotel Wi-Fi</body></html>";

async function failureOf(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error("expected a failure");
}

function answerFetch(status: number, body: string, type = "application/json") {
  global.fetch = jest.fn(async () => new Response(body, { status, headers: { "content-type": type } }));
}

const completion = { uploadId: "u1", filename: "IMG_1.MOV", md5: "abc", userId: 1, deviceCreatedAt: null, deviceModifiedAt: null };

describe("the upload transport tells the server's answers from others (#3277)", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("takes a portal's 200 page to the exists check for a foreign answer", async () => {
    answerFetch(200, PORTAL, "text/html");
    expect(await failureOf(transport().exists("h1"))).toBeInstanceOf(ForeignAnswerError);
  });

  it("takes a proxy's 403 page to the exists check for a foreign answer", async () => {
    answerFetch(403, PORTAL, "text/html");
    expect(isForeignAnswer(await failureOf(transport().exists("h1")))).toBe(true);
  });

  it("takes the server's own refusal of the exists check as its answer", async () => {
    answerFetch(403, JSON.stringify({ errors: [{ field: "detail", message: "You do not have permission." }] }));
    const error = await failureOf(transport().exists("h1"));
    expect(isForeignAnswer(error)).toBe(false);
    expect(error).toMatchObject({ status: 403 });
  });

  it.each([true, false])("reads whether the server has the photo (%s)", async (known) => {
    answerFetch(200, JSON.stringify({ exists: known }));
    await expect(transport().exists("h1")).resolves.toBe(known);
  });

  it("marks a dropped connection to the exists check as one", async () => {
    global.fetch = jest.fn(async () => Promise.reject(new TypeError("Network request failed")));
    const error = await failureOf(transport().exists("h1"));
    expect(isNetworkFailure(error)).toBe(true);
    expect(isOutage(error)).toBe(true);
  });

  it.each([
    ["a portal's page", PORTAL],
    ["an answer without an upload id", JSON.stringify({ offset: 1_000_000 })],
    ["an answer without an offset", JSON.stringify({ upload_id: "u1" })],
  ])("takes %s to a part for a foreign answer", async (_label, body) => {
    place(fileOf(1_500_000));
    mockDisk.answer = () => ({ status: 200, body });
    expect(await failureOf(transport().uploadFile(input()))).toBeInstanceOf(ForeignAnswerError);
  });

  it("takes a proxy's 403 page to a part for a foreign answer", async () => {
    place(fileOf(1_500_000));
    mockDisk.answer = () => ({ status: 403, body: PORTAL });
    const error = await failureOf(transport().uploadFile(input()));
    expect(isForeignAnswer(error)).toBe(true);
    expect(String(error)).toContain("HTTP 403");
  });

  it("takes the server's own refusal of a part as its answer and keeps its reason", async () => {
    place(fileOf(1_500_000));
    mockDisk.answer = () => ({ status: 403, body: '{"detail": "No scan directory configured"}' });
    const error = await failureOf(transport().uploadFile(input()));
    expect(error).toBeInstanceOf(HttpError);
    expect(isForeignAnswer(error)).toBe(false);
    expect(String(error)).toContain("No scan directory configured");
  });

  it("keeps a proxy's 413 a refusal, not an outage", async () => {
    place(fileOf(1_500_000));
    mockDisk.answer = () => ({ status: 413, body: PORTAL });
    const error = await failureOf(transport().uploadFile(input()));
    expect(error).toMatchObject({ status: 413 });
    expect(isOutage(error)).toBe(false);
    expect(isNetworkFailure(error)).toBe(false);
  });

  it("marks a part whose connection dropped as a network failure", async () => {
    place(fileOf(1_500_000));
    mockDisk.answer = () => {
      throw new Error("The network connection was lost.");
    };
    expect(isNetworkFailure(await failureOf(transport().uploadFile(input())))).toBe(true);
  });

  it("still forgets a stale upload the server refused at completion", async () => {
    answerFetch(400, '{"detail": "md5 checksum does not match"}');
    const error = await failureOf(transport().complete(completion));
    expect(uploadIsStale(error)).toBe(true);
    expect(isForeignAnswer(error)).toBe(false);
    expect(String(error)).toContain("md5 checksum does not match");
  });

  it("takes a portal's page to the completion for a foreign answer", async () => {
    answerFetch(200, PORTAL, "text/html");
    expect(await failureOf(transport().complete(completion))).toBeInstanceOf(ForeignAnswerError);
  });
});
