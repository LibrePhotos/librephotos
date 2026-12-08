import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { Lightbox } from "./Lightbox";
import type { ContentViewerProps, LightboxItem } from "./lightbox.types";

const viewer = vi.fn<(props: ContentViewerProps) => void>();

vi.mock("./ContentViewer", () => ({
  ContentViewer: (props: ContentViewerProps) => {
    viewer(props);
    return null;
  },
}));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ userId: 1, isAuthenticated: true }) }));
vi.mock("../../api_client/photos/hooks", () => ({ useFetchPhotoDetailsQuery: () => ({ data: undefined }) }));
vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
});

const photo = (id: string): LightboxItem => ({ id, image_hash: `h${id}` });
const library = ["a", "b", "c", "d"].map(photo);

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  viewer.mockClear();
});

async function lightboxAt(selected: string) {
  const container = document.createElement("div");
  const mounted = createRoot(container);
  root = mounted;
  const render = async (address: string) =>
    act(async () => {
      mounted.render(
        <MantineProvider>
          <Lightbox
            idx2hash={library}
            selectedImage={address}
            isPublic={false}
            onCloseRequest={() => {}}
            onChangedIndex={() => {}}
            onImageChange={() => {}}
          />
        </MantineProvider>
      );
    });
  await render(selected);
  const props = () => defined(viewer.mock.calls.at(-1))[0];
  return {
    props,
    addressNames: render,
    async next() {
      await act(async () => props().onMoveNextRequest());
    },
  };
}

describe("Lightbox and an address that catches up late", () => {
  it("stays on the photo stepped to when the address of an earlier step arrives", async () => {
    const view = await lightboxAt("a");
    await view.next();
    await view.next();
    expect(view.props().mainSrc).toBe("c");

    await view.addressNames("b");
    expect(view.props().mainSrc).toBe("c");

    await view.addressNames("c");
    expect(view.props().mainSrc).toBe("c");
    await view.next();
    expect(view.props().mainSrc).toBe("d");
  });

  it("follows the address again once it named the photo stepped to", async () => {
    const view = await lightboxAt("a");
    await view.next();
    await view.addressNames("b");

    await view.addressNames("d");
    expect(view.props().mainSrc).toBe("d");
  });
});
