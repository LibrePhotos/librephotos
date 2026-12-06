import { ApiError, ForeignAnswerError, isForeignAnswer, isNetworkFailure, isOutage } from "@librephotos/api-client";
import { createExpoUploadTransport } from "../expo-transport";

type UploadAnswer = { status: number; body: string } | Error;

const mockUploadAnswer: { next: UploadAnswer } = { next: { status: 200, body: '{"upload_id": "u1"}' } };

jest.mock("expo-file-system/legacy", () => ({
  FileSystemSessionType: { BACKGROUND: 0 },
  FileSystemUploadType: { MULTIPART: 1 },
  getInfoAsync: async () => ({ exists: true, size: 3, md5: "abc" }),
  createUploadTask: () => ({
    uploadAsync: async () => {
      const answer = mockUploadAnswer.next;
      if (answer instanceof Error) throw answer;
      return answer;
    },
    cancelAsync: async () => undefined,
  }),
}));
jest.mock("expo-media-library/legacy", () => ({ getAssetInfoAsync: async () => ({ localUri: "file:///a.jpg" }) }));

const transport = createExpoUploadTransport({
  serverAddress: () => "https://photos.example",
  getAccessToken: async () => "token",
});

const input = { assetId: "a1", uri: "file:///a.jpg", filename: "a.jpg", type: "image", hash: "h1", userId: 1 };

function answerFetch(status: number, body: string, type = "application/json") {
  global.fetch = jest.fn(async () => new Response(body, { status, headers: { "content-type": type } }));
}

async function failureOf(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error("expected a failure");
}

const PORTAL = "<html><body>Sign in to the hotel Wi-Fi</body></html>";

describe("the upload transport tells the server's answers from others (#3277)", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    mockUploadAnswer.next = { status: 200, body: '{"upload_id": "u1"}' };
  });

  it("takes a portal's 200 page to the exists check for a foreign answer", async () => {
    answerFetch(200, PORTAL, "text/html");
    const error = await failureOf(transport.exists("h1"));
    expect(error).toBeInstanceOf(ForeignAnswerError);
  });

  it("takes a proxy's 403 page to the exists check for a foreign answer", async () => {
    answerFetch(403, PORTAL, "text/html");
    const error = await failureOf(transport.exists("h1"));
    expect(error).toBeInstanceOf(ApiError);
    expect(isForeignAnswer(error)).toBe(true);
  });

  it("takes the server's own refusal of the exists check as its answer", async () => {
    answerFetch(403, JSON.stringify({ errors: [{ field: "detail", message: "You do not have permission." }] }));
    const error = await failureOf(transport.exists("h1"));
    expect(isForeignAnswer(error)).toBe(false);
    expect(error).toMatchObject({ status: 403 });
  });

  it("reads what the server says about the photo", async () => {
    answerFetch(200, '{"exists": true}');
    await expect(transport.exists("h1")).resolves.toBe(true);
  });

  it("marks a dropped connection as one", async () => {
    global.fetch = jest.fn(async () => Promise.reject(new TypeError("Network request failed")));
    const error = await failureOf(transport.exists("h1"));
    expect(isNetworkFailure(error)).toBe(true);
    expect(isOutage(error)).toBe(true);
  });

  it("takes a portal's 200 page to the upload for a foreign answer", async () => {
    mockUploadAnswer.next = { status: 200, body: PORTAL };
    const error = await failureOf(transport.uploadFile(input));
    expect(error).toBeInstanceOf(ForeignAnswerError);
  });

  it("takes a proxy's 403 page to the upload for a foreign answer", async () => {
    mockUploadAnswer.next = { status: 403, body: PORTAL };
    const error = await failureOf(transport.uploadFile(input));
    expect(isForeignAnswer(error)).toBe(true);
    expect(String(error)).toContain("HTTP 403");
  });

  it("takes the server's own refusal of the upload as its answer, and keeps its reason", async () => {
    mockUploadAnswer.next = { status: 403, body: '{"detail": "No scan directory configured"}' };
    const error = await failureOf(transport.uploadFile(input));
    expect(isForeignAnswer(error)).toBe(false);
    expect(String(error)).toContain("No scan directory configured");
  });

  it("marks an upload whose connection dropped as a network failure", async () => {
    mockUploadAnswer.next = new Error("The network connection was lost.");
    const error = await failureOf(transport.uploadFile(input));
    expect(isNetworkFailure(error)).toBe(true);
  });

  it("takes the server's own refusal of the completion as its answer", async () => {
    answerFetch(400, '{"detail": "md5 checksum does not match"}');
    const error = await failureOf(
      transport.complete({ uploadId: "u1", filename: "a.jpg", md5: "abc", userId: 1, deviceCreatedAt: null, deviceModifiedAt: null })
    );
    expect(isForeignAnswer(error)).toBe(false);
    expect(String(error)).toContain("md5 checksum does not match");
  });

  it("takes a portal's page to the completion for a foreign answer", async () => {
    answerFetch(200, PORTAL, "text/html");
    const error = await failureOf(
      transport.complete({ uploadId: "u1", filename: "a.jpg", md5: "abc", userId: 1, deviceCreatedAt: null, deviceModifiedAt: null })
    );
    expect(error).toBeInstanceOf(ForeignAnswerError);
  });
});
