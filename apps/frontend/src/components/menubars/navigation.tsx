import type { MantineColor } from "@mantine/core";
import type { Icon } from "@tabler/icons-react";
import { IconAlbum as Album, IconPhoto as Photo, IconTrash as Trash, IconUsers as Users } from "@tabler/icons-react";
import type { TFunction } from "i18next";

type SubmenuItem = {
  label: string;
  link: string;
  icon: Icon;
  header: string;
  separator: boolean;
  disabled: boolean;
  color: MantineColor;
};

type MenuItem = {
  label: string;
  link: string;
  icon: Icon;
  color?: MantineColor;
  display?: boolean;
  submenu?: Array<Partial<SubmenuItem>>;
  /** Paths whose sub-pages also highlight this entry; defaults to [link]. */
  activePrefixes?: string[];
};

export const TRASH_LINK = "/deleted";
export const SHARING_LINK = "/sharing";

/** Whether a nav entry is the current section, e.g. Albums on /album/user/3. */
export function isNavItemActive(item: Pick<MenuItem, "link" | "activePrefixes">, pathname: string): boolean {
  return (item.activePrefixes ?? [item.link]).some(prefix =>
    // "/" prefixes every path, so the timeline entry only matches itself.
    prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

type Shown = Readonly<{ isAuthenticated: boolean; showsSharing: boolean }>;

export function getNavigationItems(
  t: TFunction<"translation", undefined>,
  { isAuthenticated, showsSharing }: Shown
): Array<MenuItem> {
  return [
    {
      label: t("sidemenu.photos"),
      link: "/",
      icon: Photo,
      color: "green",
      // The views the Photos header dropdown switches between.
      activePrefixes: [
        "/",
        "/photos",
        "/favorites",
        "/videos",
        "/recent",
        "/hidden",
        "/archived",
        "/notimestamp",
        "/nolocation",
        "/noalbum",
        "/screenshots",
        "/documents",
        "/memories",
        "/organizing",
      ],
    },
    // The face dashboard belongs to People, which is under Albums
    {
      label: t("sidemenu.albums"),
      link: "/album",
      icon: Album,
      activePrefixes: ["/album", "/faces", "/movies", "/photo-books"],
    },
    {
      label: t("sidemenu.sharing"),
      link: SHARING_LINK,
      display: isAuthenticated && showsSharing,
      icon: Users,
      color: "red",
    },
    { label: t("photos.deleted"), link: TRASH_LINK, icon: Trash, color: "gray" },
  ];
}
