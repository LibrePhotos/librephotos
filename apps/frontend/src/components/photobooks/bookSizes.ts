import { PHOTO_BOOK_PAGE_MM, type PhotoBookSize } from "@librephotos/api-client";
import type { TFunction } from "i18next";

const MM_PER_INCH = 25.4;

export function sizeName(size: PhotoBookSize, t: TFunction): string {
  switch (size) {
    case "square-21":
    case "square-30":
      return t("photoBooks.sizes.square");
    case "a4-landscape":
      return t("photoBooks.sizes.a4Landscape");
    case "a4-portrait":
      return t("photoBooks.sizes.a4Portrait");
    case "letter-landscape":
      return t("photoBooks.sizes.letterLandscape");
  }
}

export function sizeDimensions(size: PhotoBookSize, t: TFunction, language: string): string {
  const [w, h] = PHOTO_BOOK_PAGE_MM[size];
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  if (size === "letter-landscape") {
    return t("photoBooks.sizes.inches", { w: number.format(w / MM_PER_INCH), h: number.format(h / MM_PER_INCH) });
  }
  return t("photoBooks.sizes.cm", { w: number.format(w / 10), h: number.format(h / 10) });
}

export function sizeLabel(size: PhotoBookSize, t: TFunction, language: string): string {
  const name = sizeName(size, t);
  if (size !== "square-21" && size !== "square-30") return name;
  return t("photoBooks.sizes.named", { name, dimensions: sizeDimensions(size, t, language) });
}

export function bookMeta(book: Readonly<{ size: PhotoBookSize; page_count: number }>, t: TFunction, language: string) {
  return t("photoBooks.meta", {
    pages: t("photoBooks.pageCount", { count: book.page_count }),
    size: sizeLabel(book.size, t, language),
  });
}

export function pageAspect(size: PhotoBookSize): number {
  const [w, h] = PHOTO_BOOK_PAGE_MM[size];
  return w / h;
}
