/**
 * The lightbox's share-link dialog (issue #2028).
 *
 * The link is shown with a copy button instead of being copied after the
 * request returns: by then the click that started it is gone, and Safari
 * refuses the clipboard write.
 *
 * The link was made by an effect on open, twice under StrictMode, and a failed
 * replace cleared it and said "failed" although the old link still worked.
 */
import type { Photo, PhotoShare } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { DateTime } from "luxon";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { LinkClosedError } from "../../api_client/linkWrites";
import type { usePhotoShareMutation } from "../../api_client/photos/hooks/usePhotoShareMutation";
import i18n from "../../i18n";
import { parseInstant } from "../../util/dateUtils";
import { makePhoto } from "../lightbox/photoFixture.test-utils";
import { PhotoShareLinkModal } from "./PhotoShareLinkModal";
import { qrSquares } from "./qrMatrix";

// The part of the real hook's result the dialog reads, so a change to its
// mutate signatures fails the typecheck here too.
type ShareMutation = ReturnType<typeof usePhotoShareMutation>;
type ShareMutationFake = {
  mutate: Mock<ShareMutation["mutate"]>;
  mutateAsync: Mock<ShareMutation["mutateAsync"]>;
};

const mutation: ShareMutationFake = {
  mutate: vi.fn<ShareMutation["mutate"]>(),
  mutateAsync: vi.fn<ShareMutation["mutateAsync"]>(),
};

const LINK: PhotoShare = { enabled: true, slug: "abc", url: "/public/p/abc", expires_at: null };

const address = vi.hoisted(() => ({ share: "https://photos.example" }));
const download = vi.hoisted(() => vi.fn<(file: { name: string }) => void>());

vi.mock("../../api_client/urls", () => ({
  serverAddress: "",
  get shareAddress() {
    return address.share;
  },
}));
vi.mock("../lightbox/downloadPhotoFile", () => ({ downloadPhotoFile: download }));
vi.mock("../../api_client/photos/hooks", () => ({ usePhotoShareMutation: () => mutation }));

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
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
  document.body.innerHTML = "";
  address.share = "https://photos.example";
  download.mockReset();
  mutation.mutate.mockReset();
  mutation.mutateAsync.mockReset().mockResolvedValue(LINK);
});

async function renderModal(photoId: string | null, onClose = vi.fn<() => void>(), photo?: Photo) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <React.StrictMode>
        <MantineProvider env="test">
          <PhotoShareLinkModal photoId={photoId} photo={photo} onClose={onClose} />
        </MantineProvider>
      </React.StrictMode>
    );
  });
  return { onClose };
}

function buttonNamed(label: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll("button")).find(b => b.textContent === label);
  if (!button) {
    throw new Error(`no button named "${label}"`);
  }
  return button;
}

/** The confirm button in the open confirmation popover, labelled like its trigger. */
function confirmButton(label: string): HTMLButtonElement {
  const dialog = document.querySelector(`[role="dialog"][aria-label="${label}"]`);
  const button = Array.from(dialog?.querySelectorAll("button") ?? []).find(b => b.textContent === label);
  if (!button) {
    throw new Error(`no confirmation button named "${label}"`);
  }
  return button;
}

describe("PhotoShareLinkModal", () => {
  it("creates the link once when opened, under StrictMode too, without touching anything else", async () => {
    await renderModal("photo-1");

    expect(mutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ photoId: "photo-1", action: "enable" });
    expect(mutation.mutate).not.toHaveBeenCalled();
  });

  it("shows the full link so it can be copied from a fresh click", async () => {
    await renderModal("photo-1");

    expect(document.querySelector("input")?.value).toBe("https://photos.example/public/p/abc");
  });

  describe("says who can open the link", () => {
    const photo = makePhoto({ id: "photo-1", image_path: ["/photos/Beach.jpg"] });

    it("on this computer only, and downloads the photo to send it instead", async () => {
      address.share = "http://localhost:3000";
      await renderModal("photo-1", undefined, photo);

      expect(document.querySelector("input")?.value).toBe("http://localhost:3000/public/p/abc");
      expect(document.body.textContent).toContain(i18n.t("sharing.reach.computerphoto"));
      await act(async () => buttonNamed(i18n.t("sharing.reach.download")).click());
      expect(download).toHaveBeenCalledWith(expect.objectContaining({ name: "Beach.jpg" }));
    });

    it.each([
      ["pending", "lightbox.original.reason.rendering"],
      ["failed", "lightbox.download.editedFailed"],
    ] as const)("without giving the original away while the edited picture is %s", async (rendition, reason) => {
      address.share = "http://localhost:3000";
      const edit = { version: 2, rendition, width: 1, height: 1 };
      await renderModal("photo-1", undefined, { ...photo, edit });

      const button = buttonNamed(i18n.t("sharing.reach.download"));
      expect(button.getAttribute("aria-disabled")).toBe("true");
      const reasonId = button.getAttribute("aria-describedby") ?? "";
      expect(document.getElementById(reasonId)?.textContent).toBe(i18n.t(reason));
      await act(async () => button.click());
      expect(download).not.toHaveBeenCalled();
    });

    it("and downloads the edited picture once it is ready", async () => {
      address.share = "http://localhost:3000";
      const edit = { version: 2, rendition: "ready" as const, width: 1, height: 1 };
      await renderModal("photo-1", undefined, { ...photo, edit });

      await act(async () => buttonNamed(i18n.t("sharing.reach.download")).click());
      expect(download).toHaveBeenCalledWith(expect.objectContaining({ name: "Beach-edited.jpg" }));
    });

    it("in the home network only", async () => {
      address.share = "http://photos.local:3000";
      await renderModal("photo-1");

      expect(document.body.textContent).toContain(i18n.t("sharing.reach.homephoto"));
      expect(document.body.textContent).not.toContain(i18n.t("sharing.reach.download"));
    });

    it("says nothing about a link that works everywhere", async () => {
      await renderModal("photo-1", undefined, photo);

      expect(document.querySelector('[role="alert"]')).toBeNull();
    });
  });

  it("replaces and revokes through the same mutation, closing after a revoke", async () => {
    const { onClose } = await renderModal("photo-1");
    mutation.mutateAsync.mockClear().mockResolvedValue({ ...LINK, url: "/public/p/new" });

    // Both end the link recipients already have, so each asks first.
    await act(async () => buttonNamed(i18n.t("sharing.rotateLink")).click());
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    await act(async () => confirmButton(i18n.t("sharing.rotateLink")).click());
    expect(mutation.mutateAsync).toHaveBeenLastCalledWith({ photoId: "photo-1", action: "rotate" });
    expect(document.querySelector("input")?.value).toBe("https://photos.example/public/p/new");

    await act(async () => buttonNamed(i18n.t("sharing.revokeLink")).click());
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => confirmButton(i18n.t("sharing.revokeLink")).click());
    expect(mutation.mutateAsync).toHaveBeenLastCalledWith({ photoId: "photo-1", action: "disable" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps showing the old link, which still works, when replacing it fails", async () => {
    await renderModal("photo-1");
    mutation.mutateAsync.mockRejectedValue(new Error("refused"));

    await act(async () => buttonNamed(i18n.t("sharing.rotateLink")).click());
    await act(async () => confirmButton(i18n.t("sharing.rotateLink")).click());

    expect(document.querySelector("input")?.value).toBe("https://photos.example/public/p/abc");
    expect(document.body.textContent).toContain(i18n.t("sharing.rotateLinkFailed"));
    expect(document.body.textContent).not.toContain(i18n.t("sharing.photoLinkFailed"));
  });

  it("leaves the link alone when the confirmation is cancelled", async () => {
    await renderModal("photo-1");
    mutation.mutateAsync.mockClear();

    await act(async () => buttonNamed(i18n.t("sharing.revokeLink")).click());
    expect(document.body.textContent).toContain(i18n.t("sharing.revokeLinkConfirm"));
    const dialog = document.querySelector(`[role="dialog"][aria-label="${i18n.t("sharing.revokeLink")}"]`);
    const cancel = Array.from(dialog?.querySelectorAll("button") ?? []).find(b => b.textContent === i18n.t("cancel"));
    expect(cancel).toBeDefined();
    await act(async () => cancel?.click());

    expect(mutation.mutate).not.toHaveBeenCalled();
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
  });

  // The Modal hears Escape on window first: without an opt-out on the focused
  // button it closed the whole share dialog along with the confirmation.
  it("closes only the confirmation on Escape", async () => {
    const { onClose } = await renderModal("photo-1");

    await act(async () => buttonNamed(i18n.t("sharing.revokeLink")).click());
    const cancel = buttonNamed(i18n.t("cancel"));
    cancel.focus();
    await act(async () => {
      cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain(i18n.t("sharing.revokeLinkConfirm"));
    expect(mutation.mutateAsync).not.toHaveBeenCalledWith(expect.objectContaining({ action: "disable" }));
  });

  it("shows the full link as a QR code and closes only the code on Escape", async () => {
    const { onClose } = await renderModal("photo-1");

    const qrButton = document.querySelector<HTMLButtonElement>(`button[aria-label="${i18n.t("sharing.showQrCode")}"]`);
    await act(async () => qrButton?.click());
    const dialog = document.querySelector(`[role="dialog"][aria-label="${i18n.t("sharing.qrCode")}"]`);
    expect(dialog?.querySelector("path")?.getAttribute("d")).toBe(
      qrSquares("https://photos.example/public/p/abc").path
    );
    const download = dialog?.querySelector<HTMLElement>("a[download]");
    download?.focus();
    await act(async () => {
      download?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(qrButton?.getAttribute("aria-expanded")).toBe("false");
  });

  it("says so when the link could not be created", async () => {
    mutation.mutateAsync.mockRejectedValue(new Error("refused"));

    await renderModal("photo-1");

    expect(document.body.textContent).toContain(i18n.t("sharing.photoLinkFailed"));
    expect(document.querySelector("input")).toBeNull();
  });

  it("does nothing while closed", async () => {
    await renderModal(null);

    expect(mutation.mutate).not.toHaveBeenCalled();
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
  });

  describe("expiry", () => {
    it("saves a preset at once through enable, and Never clears it", async () => {
      await renderModal("photo-1");
      mutation.mutateAsync.mockClear();

      await act(async () => buttonNamed(i18n.t("sharing.days7")).click());
      const sent = mutation.mutateAsync.mock.lastCall?.[0];
      expect(sent).toMatchObject({ photoId: "photo-1", action: "enable" });
      const days = parseInstant(sent?.expiresAt ?? "").diffNow("days").days;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThan(7.1);

      await act(async () => buttonNamed(i18n.t("sharing.never")).click());
      expect(mutation.mutateAsync).toHaveBeenLastCalledWith({ photoId: "photo-1", action: "enable", expiresAt: null });
      expect(document.body.textContent).toContain(i18n.t("sharing.neverExpires"));
    });

    it("shows the link's current expiry in the date field", async () => {
      const at = DateTime.now().plus({ days: 3 }).startOf("minute");
      mutation.mutateAsync.mockResolvedValue({ ...LINK, expires_at: at.toUTC().toISO() });

      await renderModal("photo-1");

      const field = document.querySelector<HTMLInputElement>('input[type="datetime-local"]');
      expect(parseInstant(field?.value ?? "").toMillis()).toBe(at.toMillis());
      expect(document.body.textContent).not.toContain("Visitors are told the link has expired");
      expect(document.body.textContent).toMatch(/Expires in [23] days/);
    });

    it("says an expired link is closed and how to open it again", async () => {
      mutation.mutateAsync.mockResolvedValue({ ...LINK, expires_at: DateTime.now().minus({ days: 2 }).toISO() });

      await renderModal("photo-1");

      expect(document.body.textContent).toContain("Expired 2 days ago. Visitors are told the link has expired");
      const hint = Array.from(document.querySelectorAll("p")).find(p =>
        p.textContent?.startsWith("Expired 2 days ago")
      );
      const field = document.querySelector('input[type="datetime-local"]');
      expect(hint && field && hint.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      const qrButton = document.querySelector<HTMLButtonElement>(
        `button[aria-label="${i18n.t("sharing.showQrCode")}"]`
      );
      await act(async () => qrButton?.click());
      const panel = document.querySelector(`[role="dialog"][aria-label="${i18n.t("sharing.qrCode")}"]`);
      expect(panel?.querySelector("svg")).not.toBeNull();
      expect(panel?.textContent).toContain(i18n.t("sharing.qrCodeExpired"));
    });

    it("sends quick changes one at a time and skips the ones overtaken", async () => {
      await renderModal("photo-1");
      mutation.mutateAsync.mockClear();
      let finishFirst: (share: typeof LINK) => void = () => {};
      mutation.mutateAsync.mockImplementationOnce(
        () =>
          new Promise(resolve => {
            finishFirst = resolve;
          })
      );

      await act(async () => buttonNamed(i18n.t("sharing.days7")).click());
      await act(async () => buttonNamed(i18n.t("sharing.days30")).click());
      await act(async () => buttonNamed(i18n.t("sharing.never")).click());
      expect(mutation.mutateAsync).toHaveBeenCalledTimes(1);

      await act(async () => finishFirst(LINK));

      expect(mutation.mutateAsync).toHaveBeenCalledTimes(2);
      expect(mutation.mutateAsync).toHaveBeenLastCalledWith({ photoId: "photo-1", action: "enable", expiresAt: null });
    });

    it("says the link was revoked when an expiry change finds it closed", async () => {
      await renderModal("photo-1");
      mutation.mutateAsync.mockRejectedValueOnce(new LinkClosedError());

      await act(async () => buttonNamed(i18n.t("sharing.days30")).click());

      expect(document.body.textContent).toContain(i18n.t("sharing.linkRevokedElsewhere"));
      expect(document.querySelector("input")).toBeNull();
    });

    it("says so when the expiry could not be saved", async () => {
      await renderModal("photo-1");
      mutation.mutateAsync.mockRejectedValueOnce(new Error("refused"));

      await act(async () => buttonNamed(i18n.t("sharing.days30")).click());

      expect(document.body.textContent).toContain(i18n.t("sharing.expirySaveFailed"));
    });

    it("keeps the expiry when the link is replaced", async () => {
      const at = DateTime.now().plus({ days: 3 }).startOf("minute");
      mutation.mutateAsync.mockResolvedValue({ ...LINK, expires_at: at.toUTC().toISO() });
      await renderModal("photo-1");
      mutation.mutateAsync.mockResolvedValue({ ...LINK, url: "/public/p/new", expires_at: at.toUTC().toISO() });

      await act(async () => buttonNamed(i18n.t("sharing.rotateLink")).click());
      await act(async () => confirmButton(i18n.t("sharing.rotateLink")).click());

      const field = document.querySelector<HTMLInputElement>('input[type="datetime-local"]');
      expect(parseInstant(field?.value ?? "").toMillis()).toBe(at.toMillis());
    });
  });
});

describe("PhotoShareLinkModal opened for a link from the list (#3296)", () => {
  const LISTED: PhotoShare = { enabled: true, slug: "listed", url: "/public/p/listed", expires_at: null };

  async function renderFor(photoId: string | null, link: PhotoShare | null, onClose: () => void) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const render = async (id: string | null, shown: PhotoShare | null) =>
      act(async () => {
        root.render(
          <MantineProvider env="test">
            <PhotoShareLinkModal photoId={id} link={shown} onClose={onClose} />
          </MantineProvider>
        );
      });
    await render(photoId, link);
    return { render };
  }

  it("shows the listed link and sends nothing until the expiry is changed", async () => {
    await renderFor("photo-1", LISTED, vi.fn<() => void>());

    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    expect(document.querySelector("input")?.value).toBe("https://photos.example/public/p/listed");
  });

  it("says the link was revoked when it was revoked elsewhere before the expiry change", async () => {
    await renderFor("photo-1", LISTED, vi.fn<() => void>());
    mutation.mutateAsync.mockRejectedValueOnce(new LinkClosedError());

    await act(async () => buttonNamed(i18n.t("sharing.days30")).click());

    expect(mutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ action: "enable", photoId: "photo-1" })
    );
    expect(mutation.mutateAsync.mock.calls[0]?.[0].expiresAt).toEqual(expect.any(String));
    expect(document.body.textContent).toContain(i18n.t("sharing.linkRevokedElsewhere"));
  });

  it("does not close the dialog of another photo when a revoke answers late", async () => {
    const onClose = vi.fn<() => void>();
    const { render } = await renderFor("photo-1", LISTED, onClose);
    let answer: (share: PhotoShare) => void = () => {};
    mutation.mutateAsync.mockImplementationOnce(() => new Promise(resolve => void (answer = resolve)));
    await act(async () => buttonNamed(i18n.t("sharing.revokeLink")).click());
    await act(async () => confirmButton(i18n.t("sharing.revokeLink")).click());

    await render(null, null);
    await render("photo-2", { ...LISTED, url: "/public/p/second" });
    await act(async () => answer({ ...LISTED, enabled: false, url: null, slug: null }));

    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("input")?.value).toBe("https://photos.example/public/p/second");
  });
});
