import { normalizeExtension } from "@librephotos/local-db";
import { useId, useState } from "react";
import { t, useT } from "../i18n";
import { TextInput } from "../ui/Inputs";

export const COMMON_EXTENSIONS = ["jpg", "heic", "png", "webp", "avif", "jxl", "tif", "dng", "cr3", "cr2", "nef", "arw", "raf", "orf", "rw2", "mp4", "mov"];

export const extensionError = (): string => t("searchFilters.extensionLike");

export function ExtensionFilter({ value, onChange }: { value: string | undefined; onChange(extension: string | undefined): void }) {
  useT();
  const [shown, setShown] = useState(value);
  const [draft, setDraft] = useState(value ?? "");
  const [error, setError] = useState<string | null>(null);
  const listId = useId();
  if (shown !== value) {
    setShown(value);
    setDraft(value ?? "");
    setError(null);
  }
  const apply = (text: string) => {
    const extension = text.trim() === "" ? undefined : normalizeExtension(text);
    if (extension === null) {
      setError(extensionError());
      return;
    }
    setError(null);
    setDraft(extension ?? "");
    if (extension !== value) onChange(extension);
  };
  return (
    <>
      <TextInput
        label={t("searchfilter.file.extension")}
        placeholder={t("searchfilter.file.extensionplaceholder")}
        value={draft}
        list={listId}
        error={error}
        onChange={e => {
          setDraft(e.target.value);
          if (e.nativeEvent instanceof InputEvent && e.nativeEvent.inputType === "insertReplacementText") apply(e.target.value);
        }}
        onBlur={() => apply(draft)}
        onKeyDown={e => {
          if (e.key === "Enter") apply(draft);
        }}
        data-testid="search-filter-extension"
      />
      <datalist id={listId}>
        {COMMON_EXTENSIONS.map(ext => (
          <option key={ext} value={ext} />
        ))}
      </datalist>
    </>
  );
}
