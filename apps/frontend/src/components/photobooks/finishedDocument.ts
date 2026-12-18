import type { PhotoBookDocument, PhotoBookTextItem } from "@librephotos/api-client";
import { fitTextHeights, fitTitle } from "../photobook/document/textFit";
import type { FillResult } from "../photobook/layout/fill";
import { sharedMeasure } from "../photobook/text/draw";
import { loadBookFonts } from "../photobook/text/fonts";

export async function finishedDocument(plan: Pick<FillResult, "document" | "titleId">): Promise<PhotoBookDocument> {
  const texts = plan.document.pages.flatMap(page =>
    page.items.filter((item): item is PhotoBookTextItem => item.kind === "text")
  );
  await loadBookFonts(texts);
  const measure = sharedMeasure();
  const fitted = plan.titleId === null ? plan.document : fitTitle(plan.document, plan.titleId, measure);
  return fitTextHeights(fitted, measure);
}
