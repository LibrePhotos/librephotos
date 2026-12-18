import type { KeyboardEvent } from "react";

export function keepEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") event.preventDefault();
}
