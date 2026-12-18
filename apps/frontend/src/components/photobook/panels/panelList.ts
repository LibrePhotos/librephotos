import {
  IconBook2,
  IconFiles,
  IconLayoutDashboard,
  IconPalette,
  IconPhoto,
  IconTypography,
  type Icon,
} from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { BookPanelId } from "../workspace/BookViewContext";

export type BookPanelEntry = {
  id: BookPanelId;
  icon: Icon;
  label: ParseKeys;
  place: "top" | "bottom";
};

export const BOOK_PANELS: readonly BookPanelEntry[] = [
  { id: "layouts", icon: IconLayoutDashboard, label: "photoBookEditor.panels.layouts", place: "top" },
  { id: "photos", icon: IconPhoto, label: "photoBookEditor.panels.photos", place: "top" },
  { id: "text", icon: IconTypography, label: "photoBookEditor.panels.text", place: "top" },
  { id: "background", icon: IconPalette, label: "photoBookEditor.panels.background", place: "top" },
  { id: "pages", icon: IconFiles, label: "photoBookEditor.panels.pages", place: "top" },
  { id: "book", icon: IconBook2, label: "photoBookEditor.panels.book", place: "bottom" },
];
