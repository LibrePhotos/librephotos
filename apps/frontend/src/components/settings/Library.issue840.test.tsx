/**
 * Repro for https://github.com/LibrePhotos/librephotos/issues/840
 *
 *   "With latest library dashboard with french language (and maybe more long languages)
 *    buttons are too small or non responsive"
 *   -> "Can we add some unitary test to make it sure it fit all the language we have?"
 *
 * The Library page (src/components/settings/Library.tsx, introduced by the
 * "library UI rework" PR librephotos-frontend#173 the reporter points at) puts every
 * action button into `<Grid.Col span={{ base: 12, sm: 2 }}>` together with
 * `<Button fullWidth>`.  Mantine turns that into a hard `max-width: 16.6667%` cap on the
 * button's box from the `sm` breakpoint upwards, and `.mantine-Button-label` is
 * `white-space: nowrap; overflow: hidden`.
 *
 * The reserved width is therefore a constant that was chosen for the short English
 * labels ("Scan", "Generate", "Train", "Rescan", "Browse"). It does not grow, and the
 * label may neither wrap nor ellipsize - it is simply cut off. Every locale whose label
 * is longer than the English one loses text, which is exactly what the French
 * screenshots in the issue show.
 *
 * This test renders the real Library page twice - once in English, once in French - and
 * asserts that no localized button label ends up in a box that is both width-locked and
 * clip-only. It should pass once the action column is allowed to size to its content
 * (or the label is allowed to wrap).
 */
// Only the stylesheets the assertions read: the Button label rules and the Grid
// column rules, plus Mantine's required base layers. jsdom's getComputedStyle
// matches every selector of every loaded stylesheet against the element, so
// with the full @mantine/core/styles.css (about 1,200 rules) reading the
// buttons' styles took three times as long and pushed this test near its 5 s
// timeout in a parallel run.
import "@mantine/core/styles/baseline.css";
import "@mantine/core/styles/default-css-variables.css";
import "@mantine/core/styles/global.css";
import "@mantine/core/styles/Button.css";
import "@mantine/core/styles/Grid.css";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
// Statically imported so the French strings load while the file is collected,
// which has no time limit. Otherwise i18n's lazy backend fetches the locale
// module in the middle of the test.
import translationFr from "../../locales/fr/translation.json";
import { defined } from "../../util/defined.test-utils";
import { Library } from "./Library";

const stubs = vi.hoisted(() => ({
  noopMutation: { mutate: () => {}, mutateAsync: async () => {}, isPending: false },
  user: {
    id: 1,
    username: "admin",
    scan_directory: "/data",
    nextcloud_server_address: "https://nextcloud.example.com",
    nextcloud_username: "user",
    nextcloud_scan_directory: "/photos",
    stack_raw_jpeg: true,
  },
  worker: { queue_can_accept_job: true },
  auth: { access: { is_admin: true } },
  nextcloudDirs: { isFetching: false, isSuccess: true, isError: false, data: [] },
  siteSettings: { data: { nextcloud_enabled: true, ocr_model: "ppocrv6_small" } },
  userList: { data: [] },
  countStats: { data: undefined },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));
vi.mock("../../api_client/auth/hooks", () => ({ useAccessToken: () => ({ data: stubs.auth }) }));
vi.mock("../../api_client/faces", () => ({
  useRescanFacesMutation: () => stubs.noopMutation,
  useTrainFacesMutation: () => stubs.noopMutation,
}));
vi.mock("../../api_client/folders/hooks/useFetchNextcloudDirsQuery", () => ({
  useFetchNextcloudDirsQuery: () => stubs.nextcloudDirs,
}));
vi.mock("../../api_client/jobs/hooks", () => ({
  useApplyDateRules: () => ({ start: () => {}, running: false }),
  useGenerateAutoAlbumsMutation: () => stubs.noopMutation,
  useGenerateOcrMutation: () => stubs.noopMutation,
  useFindThingsMutation: () => stubs.noopMutation,
  useRegenerateEventTitlesMutation: () => stubs.noopMutation,
  useRescanPhotosMutation: () => stubs.noopMutation,
  useScanNextcloudPhotosMutation: () => stubs.noopMutation,
  useScanPhotosMutation: () => stubs.noopMutation,
  useLibraryPreparationQuery: () => ({ data: undefined }),
  useWorkerQuery: () => ({ data: stubs.worker }),
}));
vi.mock("../../api_client/photos/hooks", () => ({ useDeleteMissingPhotosMutation: () => stubs.noopMutation }));
vi.mock("../../api_client/settings/hooks", () => ({ useGetSettingsQuery: () => stubs.siteSettings }));
vi.mock("../../api_client/stats/hooks", () => ({ useFetchCountStatsQuery: () => stubs.countStats }));
vi.mock("../../api_client/albums/hooks", () => ({ useFetchDateAlbumsQuery: () => ({ data: [] }) }));
vi.mock("../../api_client/user/hooks", () => ({
  useFetchUserListQuery: () => stubs.userList,
  useUpdateUserMutation: () => stubs.noopMutation,
  useRefreshUserSelfDetails: () => () => Promise.resolve(),
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../service/notifications", () => ({ notification: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../modals/ModalNextcloudScanDirectoryEdit", () => ({
  ModalNextcloudScanDirectoryEdit: () => null,
}));
// Leaving the page is covered in SaveChangesDialog.leaving.test.tsx, under a real router.
vi.mock("./useUnsavedChangesGuard", () => ({ useUnsavedChangesGuard: () => ({ status: "idle" }) }));
vi.mock("../setup/PhotoFolderModal", () => ({ PhotoFolderModal: () => null }));
vi.mock("./ProcessingStatusCard", () => ({ ProcessingStatusCard: () => null }));
vi.mock("../libraryfolders/LibraryFoldersCard", () => ({ LibraryFoldersCard: () => null }));

beforeAll(() => {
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
  // With the bundle already in the store, changeLanguage("fr") has nothing to fetch.
  i18n.addResourceBundle("fr", "translation", translationFr);
});

type ActionButton = {
  label: string;
  /** value of --col-max-width that Mantine emits for this button's Grid.Col above `sm` */
  reservedWidth: string;
  /** true when the label may neither wrap nor scroll, i.e. anything too wide is cut off */
  clipsOverflow: boolean;
};

/** Reads the max-width Mantine generated for the Grid.Col that holds `button`. */
function reservedWidthOf(button: HTMLElement): string {
  const col = button.closest(".mantine-Grid-col");
  const generatedClass = col && Array.from(col.classList).find(c => c.startsWith("__m__"));
  if (!generatedClass) return "auto";
  const rules = Array.from(document.querySelectorAll("style"))
    .map(style => style.textContent ?? "")
    .filter(css => css.includes(`.${generatedClass}{`))
    .join("");
  // last declaration wins: the one inside the `@media (min-width: 48em)` block
  const widths = [...rules.matchAll(/--col-max-width:([^;}]+)/g)].map(m => defined(m[1]).trim());
  return widths[widths.length - 1] ?? "auto";
}

function collectActionButtons(container: HTMLElement): ActionButton[] {
  return Array.from(container.querySelectorAll("button"))
    .map(button => {
      const label = button.querySelector(".mantine-Button-label");
      if (!label || !label.textContent?.trim()) return null;
      const css = getComputedStyle(label);
      return {
        label: label.textContent.trim(),
        reservedWidth: reservedWidthOf(button),
        clipsOverflow: css.whiteSpace === "nowrap" && css.overflow === "hidden" && css.textOverflow !== "ellipsis",
      };
    })
    .filter((b): b is ActionButton => b !== null);
}

async function renderLibraryIn(language: string) {
  await act(async () => {
    await i18n.changeLanguage(language);
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <Library />
      </MantineProvider>
    );
  });
  const buttons = collectActionButtons(container);
  await act(async () => {
    root.unmount();
  });
  container.remove();
  return buttons;
}

describe("issue #840 - library dashboard buttons in long languages", () => {
  // Legitimately heavy: it renders the whole Library page twice, in English and in French, and
  // reads the computed style of every button label: about 1.4 s of CPU. The default 5 s left no
  // room on a busy machine.
  it("reserves room for the localized label of every action button", { timeout: 15_000 }, async () => {
    const english = await renderLibraryIn("en");
    const french = await renderLibraryIn("fr");

    expect(french).toHaveLength(english.length);

    // A button whose box is pinned to a fixed fraction of the row *and* whose label is
    // clipped can only ever show as much text as the English label needed. Anything
    // longer is cut off - the "buttons are too small" symptom from the issue.
    const truncated = french
      .map((fr, i) => ({ french: fr.label, english: defined(english[i]).label, box: fr }))
      .filter(
        ({ french: frLabel, english: enLabel, box }) =>
          frLabel.length > enLabel.length && box.clipsOverflow && box.reservedWidth.endsWith("%")
      )
      .map(({ french: frLabel, english: enLabel, box }) => ({
        control: enLabel,
        localizedLabel: frLabel,
        reservedWidth: box.reservedWidth,
      }));

    expect(truncated).toEqual([]);
  });
});
