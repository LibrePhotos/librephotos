import { PHOTO_BOOK_SIZES } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { z } from "zod";
import { readStored, STORAGE_KEYS, writeStored } from "../../util/storage";

export const DENSITIES = ["airy", "balanced", "dense"] as const;

export const TITLE_MAX = 200;

const bookTitle = (t: TFunction) => z.string().trim().min(1, t("errornameblank")).max(TITLE_MAX);

export function makeBookTitleSchema(t: TFunction) {
  return z.object({ title: bookTitle(t) });
}

export function makeNewBookSchema(t: TFunction) {
  return z.object({
    size: z.enum(PHOTO_BOOK_SIZES),
    density: z.enum(DENSITIES),
    title: bookTitle(t),
    captions: z.boolean(),
  });
}

const StoredChoices = z.object({
  size: z.enum(PHOTO_BOOK_SIZES).catch("square-21"),
  density: z.enum(DENSITIES).catch("balanced"),
});
export type StoredChoices = z.infer<typeof StoredChoices>;

const DEFAULT_CHOICES: StoredChoices = { size: "square-21", density: "balanced" };

export function readChoices(): StoredChoices {
  return readStored(STORAGE_KEYS.photoBookNewChoices, StoredChoices, DEFAULT_CHOICES);
}

export function writeChoices(choices: StoredChoices): void {
  writeStored(STORAGE_KEYS.photoBookNewChoices, { size: choices.size, density: choices.density });
}
