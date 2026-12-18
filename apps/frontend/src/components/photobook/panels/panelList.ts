import type { Icon } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { BookPanelId } from "../workspace/BookViewContext";

export type BookPanelEntry = {
  id: BookPanelId;
  icon: Icon;
  label: ParseKeys;
  place: "top" | "bottom";
};

export const BOOK_PANELS: readonly BookPanelEntry[] = [];
