import { MantineProvider } from "@mantine/core";
import React from "react";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { AlbumSection } from "./AlbumSection";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
}));

const foldersCard = (code?: string) =>
  renderToString(
    <MantineProvider>
      <AlbumSection
        title="Folders"
        albums={[]}
        viewAllLink="/album/folder"
        countLabel="0 folders"
        variant="card"
        error={code === undefined ? undefined : { onRetry: () => {}, retrying: false, code }}
      />
    </MantineProvider>
  );

describe("the Folders card of the albums overview", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("en");
  });

  it("says that the drive is not connected instead of counting no folders", () => {
    const card = foldersCard("drive_not_connected");
    expect(card).toContain(i18n.t("directorypicker.drivenotconnected"));
    expect(card).not.toContain("0 folders");
  });

  it("counts the folders otherwise", () => {
    expect(foldersCard()).toContain("0 folders");
  });
});
