import React, { act } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, dialogButton, openDialog, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { PhotoFolderModal } from "./PhotoFolderModal";

const stubs = vi.hoisted(() => ({
  user: { id: 7, scan_directory: "" },
  chooseFolder: undefined as ((folder: string) => void) | undefined,
  saveFolder: vi.fn<(variables: unknown, options: { onSuccess: () => void }) => void>(),
  scan: vi.fn<(variables: undefined, options: { onSuccess: () => void }) => void>(),
}));

vi.mock("../../api_client/auth", () => ({ useInstallationQuery: () => ({ data: "server" }) }));
vi.mock("../../api_client/jobs", () => ({ useScanPhotosMutation: () => ({ mutate: stubs.scan, isPending: false }) }));
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
  useUpdateUserScanDirectoryMutation: () => ({ mutate: stubs.saveFolder, isPending: false }),
}));
vi.mock("./DirectoryPicker", () => ({
  DirectoryPicker: ({ onChange }: { onChange: (folder: string) => void }) => {
    stubs.chooseFolder = onChange;
    return null;
  },
}));

const onClose = vi.fn<() => void>();

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(async () => {
  document.body.innerHTML = "";
  onClose.mockReset();
  stubs.saveFolder.mockReset();
  stubs.saveFolder.mockImplementation((_variables, options) => options.onSuccess());
  stubs.scan.mockReset();
  stubs.scan.mockImplementation((_variables, options) => options.onSuccess());
  await renderInMantine(<PhotoFolderModal opened onClose={onClose} />);
});

describe("the dialog for the photo folder", () => {
  it("asks for the folder and nothing else", () => {
    const dialog = defined(openDialog());

    expect(dialog.textContent).toContain("Where are your photos?");
    expect(dialog.querySelectorAll("input")).toHaveLength(0);
    expect(dialogButton("Read my photos")).toHaveProperty("disabled", true);
  });

  it("says that the photos shown so far stay when the folder is replaced", async () => {
    const keeps = i18n.t("usersettings.account.otherfolderkeeps");
    expect(defined(openDialog()).textContent).not.toContain(keeps);

    document.body.innerHTML = "";
    await renderInMantine(<PhotoFolderModal opened onClose={onClose} isReplacing />);

    expect(defined(openDialog()).textContent).toContain(keeps);
  });

  it("saves the folder, starts reading and closes", async () => {
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));
    await click(dialogButton("Read my photos"));

    expect(stubs.saveFolder).toHaveBeenCalledWith({ id: 7, scan_directory: "E:\\Fotos" }, expect.anything());
    expect(stubs.scan).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open while the folder is refused", async () => {
    stubs.saveFolder.mockImplementation(() => {});
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));
    await click(dialogButton("Read my photos"));

    expect(onClose).not.toHaveBeenCalled();
  });
});
