import type { User } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "../../api_client/api";
import i18n from "../../i18n";
import type { ToastOptions } from "../../service/notifications/toast";
import { defined } from "../../util/defined.test-utils";
import { CategoryBadge } from "./CategoryBadge";
import { makePhoto } from "./photoFixture.test-utils";

type Answer = (status?: "ok" | "refused") => Promise<void>;
type Sent = Readonly<{ hash: string; category: string; answer: Answer }>;

const stubs = vi.hoisted(() => {
  const user: Pick<User, "id" | "favorite_min_rating" | "default_timeline_filter"> = {
    id: 1,
    favorite_min_rating: 4,
    default_timeline_filter: {},
  };
  return {
    user,
    post: vi.fn<(endpoint: string, body: { image_hashes: string[]; category: string }) => Promise<unknown>>(),
    success: vi.fn<(message: React.ReactNode, options?: ToastOptions) => void>(),
    hide: vi.fn<(id: string) => void>(),
    failed: vi.fn<(title: string, message: string) => void>(),
  };
});

vi.mock("../../api_client/api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/api")>()),
  apiClient: { post: (...args: Parameters<typeof stubs.post>) => stubs.post(...args) },
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ userId: 1 }) }));
vi.mock("../../service/notifications", () => ({
  notification: { success: stubs.success, hide: stubs.hide, requestFailed: stubs.failed },
}));

let sent: Sent[] = [];
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;

beforeAll(async () => {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  sent = [];
  stubs.post.mockReset();
  stubs.success.mockReset();
  stubs.hide.mockReset();
  stubs.failed.mockReset();
  stubs.post.mockImplementation(
    (_endpoint, { image_hashes, category }) =>
      new Promise((resolve, reject) => {
        const answer: Answer = async (status = "ok") => {
          if (status === "ok") resolve({ status: true, count: 1, updated_hashes: image_hashes });
          else reject(new Error("refused"));
          await settle();
        };
        sent.push({ hash: defined(image_hashes[0]), category, answer });
      })
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  for (const { answer } of sent) await answer();
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  queryClient.clear();
});

async function settle() {
  for (let turn = 0; turn < 5; turn += 1) {
    await act(async () => new Promise<void>(resolve => void setTimeout(resolve, 0)));
  }
}

const photo = (image_hash: string) =>
  makePhoto({
    image_hash,
    owner: { id: 1, username: "alice", first_name: "", last_name: "" },
    video: false,
    hidden: false,
    is_screenshot: true,
    is_document: false,
    category_source: "auto",
  });

const show = (image_hash: string) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <CategoryBadge photoDetail={photo(image_hash)} />
        </MantineProvider>
      </QueryClientProvider>
    )
  );

const badge = () => defined(container.querySelector<HTMLButtonElement>('button[aria-label^="Category:"]'));

async function pick(label: string) {
  await act(async () => badge().click());
  const items = Array.from(document.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
  await act(async () => defined(items.find(item => item.textContent === label)).click());
  await settle();
}

async function clickUndo(call: number) {
  const [message] = defined(stubs.success.mock.calls[call], "the toast");
  const toast = document.createElement("div");
  document.body.appendChild(toast);
  const toastRoot = createRoot(toast);
  await act(async () => toastRoot.render(<MantineProvider env="test">{message}</MantineProvider>));
  await act(async () => defined(toast.querySelector("button")).click());
  await settle();
  await act(async () => toastRoot.unmount());
}

describe("the category toast's Undo", () => {
  it("is offered for a change whose answer comes after the viewer closed", async () => {
    await show("a");
    await pick("Photo");
    await act(async () => root.render(null));
    await defined(sent[0]).answer();

    expect(stubs.success).toHaveBeenCalledOnce();
    await clickUndo(0);
    expect(sent.at(-1)).toMatchObject({ hash: "a", category: "auto" });
  });

  it("does not take away the Undo of the next photo's change, which is still being saved", async () => {
    await show("a");
    await pick("Photo");
    await defined(sent[0]).answer();
    await show("b");
    await pick("Document");
    await clickUndo(0);
    await defined(sent[1]).answer();
    await defined(sent[2]).answer();

    expect(sent.map(({ hash, category }) => [hash, category])).toEqual([
      ["a", "photo"],
      ["b", "document"],
      ["a", "auto"],
    ]);
    expect(stubs.success).toHaveBeenCalledTimes(2);
    expect(stubs.hide.mock.invocationCallOrder.at(-1)).toBeLessThan(
      defined(stubs.success.mock.invocationCallOrder.at(-1))
    );
  });

  it("waits for a change of the same photo still being saved, so the server ends on the Undo", async () => {
    await show("a");
    await pick("Photo");
    await defined(sent[0]).answer();
    await pick("Document");
    await clickUndo(0);

    expect(sent).toHaveLength(2);
    await defined(sent[1]).answer();
    expect(sent.at(-1)).toMatchObject({ hash: "a", category: "auto" });
  });

  it("says so when the server refuses it, and the badge shows what is stored", async () => {
    await show("a");
    await pick("Photo");
    await defined(sent[0]).answer();
    await clickUndo(0);
    await defined(sent[1]).answer("refused");

    expect(stubs.failed).toHaveBeenCalledOnce();
    expect(badge().textContent).toContain("Screenshot");
  });
});
