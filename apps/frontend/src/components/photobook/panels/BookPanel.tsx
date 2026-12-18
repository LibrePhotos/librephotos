import type { ReactNode } from "react";
import type { BookPanelId } from "../workspace/BookViewContext";

export function BookPanel({ id }: Readonly<{ id: BookPanelId }>): ReactNode {
  return <div data-panel={id} />;
}
