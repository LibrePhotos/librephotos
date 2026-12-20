import type { ReactNode } from "react";
import type { BookPanelId } from "../workspace/BookViewContext";
import { BackgroundPanel } from "./BackgroundPanel";
import { BookSettingsPanel } from "./BookSettingsPanel";
import { LayoutsPanel } from "./LayoutsPanel";
import { PagesPanel } from "./PagesPanel";
import { PhotosPanel } from "./PhotosPanel";
import { TextPanel } from "./TextPanel";

export function BookPanel({ id }: Readonly<{ id: BookPanelId }>): ReactNode {
  switch (id) {
    case "layouts":
      return <LayoutsPanel />;
    case "photos":
      return <PhotosPanel />;
    case "text":
      return <TextPanel />;
    case "background":
      return <BackgroundPanel />;
    case "pages":
      return <PagesPanel />;
    case "book":
      return <BookSettingsPanel />;
  }
}
