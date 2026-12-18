import type { PhotoBookDocument } from "@librephotos/api-client";
import { pageOfItem } from "../document/query";
import type { BookSelection } from "../editor/selection";
import { spreadPages, spreadsOf } from "../layout/spreads";

export function pagesOfSpread(document: PhotoBookDocument, spreadIndex: number): string[] {
  const spread = spreadsOf(document)[spreadIndex];
  return spread === undefined ? [] : spreadPages(spread).map(({ page }) => page.id);
}

export function targetPageOf(
  document: PhotoBookDocument,
  selection: Pick<BookSelection, "spread" | "items">,
  lastClicked: string | null
): string {
  const first = selection.items[0];
  const selected = first === undefined ? null : pageOfItem(document, first);
  if (selected !== null) return selected.id;
  const pages = pagesOfSpread(document, selection.spread);
  if (lastClicked !== null && pages.includes(lastClicked)) return lastClicked;
  return pages[0] ?? document.pages[0]?.id ?? "";
}
