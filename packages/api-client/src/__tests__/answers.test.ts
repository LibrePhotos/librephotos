import { describe, expect, it, vi } from "vitest";
import { isForeignAnswer, isOutage, judgeFailure, serverAnswers } from "../answers";
import { deleteUserAlbum, renameUserAlbum } from "../endpoints";
import { createApiClient, isNetworkFailure, type ApiClient } from "../transport";
import { ForeignAnswerError, ResponseParseError } from "../util/parse";

function clientAnswering(answer: (url: string) => Response | Promise<Response>): ApiClient {
  return createApiClient({
    baseUrl: "https://demo.example.com",
    tokens: {
      getAccessToken: () => null,
      getRefreshToken: () => null,
      setAccessToken: () => {},
      clearTokens: () => {},
    },
    fetch: async input => answer(String(input)),
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function page(status: number, type = "text/html; charset=utf-8", text = "<html><body>Sign in</body></html>"): Response {
  return new Response(text, { status, headers: { "content-type": type } });
}

const TRAEFIK_404 = () => page(404, "text/plain; charset=utf-8", "404 page not found\n");
const DJANGO_404 = () => page(404);
const REFUSAL = { errors: [{ field: "detail", message: "Not found.", code: "not_found" }] };
const IMAGE_TAG = { image_tag: "1.8.0", git_hash: "abc" };

const failed = (work: Promise<unknown>) =>
  work.then(
    () => {
      throw new Error("the request was taken for a success");
    },
    (error: unknown) => error
  );

async function failureOf(answer: () => Response, probe: () => Response): Promise<string> {
  const client = clientAnswering(url => (url.endsWith("/imagetag/") ? probe() : answer()));
  const error = await failed(renameUserAlbum(client, 3, "Rome"));
  return judgeFailure(error, () => serverAnswers(client));
}

describe("an answer that is not LibrePhotos'", () => {
  const up = () => json(IMAGE_TAG);

  it("refuses a change only with the server's own error body", async () => {
    expect(await failureOf(() => json(REFUSAL, 404), up)).toBe("refused");
    expect(await failureOf(() => json(REFUSAL, 403), TRAEFIK_404)).toBe("refused");
  });

  it.each([
    ["a proxy's 404 page", TRAEFIK_404],
    ["a proxy's 403 page", () => page(403)],
    ["an empty 404", () => new Response(null, { status: 404 })],
    ["another API's 404", () => json({ message: "no Route matched" }, 404)],
    ["an empty error list", () => json({ errors: [] }, 400)],
    ["a portal's 200", () => page(200)],
    ["a 200 with text", () => page(200, "text/plain", "ok")],
    ["an empty 200", () => new Response(null, { status: 200 })],
    ["JSON cut short", () => new Response('{"id": 3, "ti', { headers: { "content-type": "application/json" } })],
  ])("is an outage while the server answers nothing else: %s", async (_name, answer) => {
    expect(await failureOf(answer, answer)).toBe("outage");
  });

  it("counts a try while the server is up, so a route it does not have ends the change", async () => {
    expect(await failureOf(DJANGO_404, up)).toBe("counted");
    expect(await failureOf(DJANGO_404, () => json(REFUSAL, 401))).toBe("counted");
  });

  it("does not take a portal's 200 for the empty answer to a deletion", async () => {
    const error = await failed(
      deleteUserAlbum(
        clientAnswering(() => page(200)),
        3
      )
    );

    expect(error).toBeInstanceOf(ForeignAnswerError);
    await expect(
      deleteUserAlbum(
        clientAnswering(() => new Response(null, { status: 204 })),
        3
      )
    ).resolves.toBeUndefined();
  });

  it("asks nothing when the answer itself says it all", async () => {
    const asks = vi.fn(async () => true);
    const of = (response: Response) =>
      failed(
        renameUserAlbum(
          clientAnswering(() => response),
          3,
          "Rome"
        )
      );

    expect(await judgeFailure(await of(json(REFUSAL, 400)), asks)).toBe("refused");
    expect(await judgeFailure(await of(page(502)), asks)).toBe("outage");
    expect(await judgeFailure(await of(page(500)), asks)).toBe("counted");
    expect(await judgeFailure(await of(json(REFUSAL, 401)), asks)).toBe("counted");
    expect(await judgeFailure(await of(json({ unknown: 1 })), asks)).toBe("counted");
    expect(asks).not.toHaveBeenCalled();
  });

  it("keeps a JSON answer that breaks its schema the server's own", async () => {
    const error = await failed(
      renameUserAlbum(
        clientAnswering(() => json({ unknown: 1 })),
        3,
        "Rome"
      )
    );

    expect(error).toBeInstanceOf(ResponseParseError);
    expect(isForeignAnswer(error)).toBe(false);
  });

  it("knows the upload views' own refusal, which has a detail and no error list", async () => {
    const body = { detail: "File type not allowed" };
    const upload = await failed(clientAnswering(() => json(body, 403)).post("/upload/", {}));
    const edit = await failed(clientAnswering(() => json(body, 403)).post("/photosedit/rating/", {}));

    expect(isForeignAnswer(upload)).toBe(false);
    expect(isForeignAnswer(edit)).toBe(true);
  });

  it("is a network failure when the body stops halfway", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"id"'));
        controller.error(new TypeError("terminated"));
      },
    });
    const response = new Response(body, { headers: { "content-type": "application/json" } });
    const error = await failed(
      renameUserAlbum(
        clientAnswering(() => response),
        3,
        "Rome"
      )
    );

    expect(isNetworkFailure(error)).toBe(true);
    expect(isOutage(error)).toBe(true);
  });
});
