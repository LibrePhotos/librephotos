import type { PhotoBookDocument, PhotoBookTextItem } from "@librephotos/api-client";
import { fitTextHeights } from "../photobook/document/textFit";
import { sharedMeasure } from "../photobook/text/draw";
import { loadBookFonts } from "../photobook/text/fonts";

export async function finishedDocument(document: PhotoBookDocument): Promise<PhotoBookDocument> {
  const texts = document.pages.flatMap(page =>
    page.items.filter((item): item is PhotoBookTextItem => item.kind === "text")
  );
  await loadBookFonts(texts);
  return fitTextHeights(document, sharedMeasure());
}
