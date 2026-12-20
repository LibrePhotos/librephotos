import { TextInput, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import topClasses from "../../videoeditor/topbar/TopBar.module.css";
import { useBook } from "../editor/EditorContext";

export function BookTitle(): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <UnstyledButton
        className={topClasses.name}
        onClick={() => setDraft(editor.title)}
        aria-label={t("photoBookEditor.rename")}
      >
        {editor.title}
      </UnstyledButton>
    );
  }
  const finish = (keep: boolean) => {
    const name = draft.trim().slice(0, 200);
    if (keep && name.length > 0 && name !== editor.title) editor.rename(name);
    setDraft(null);
  };
  return (
    <TextInput
      size="xs"
      autoFocus
      aria-label={t("photoBookEditor.rename")}
      classNames={{ input: topClasses.nameInput }}
      value={draft}
      maxLength={200}
      onChange={event => setDraft(event.currentTarget.value)}
      onFocus={event => event.currentTarget.select()}
      onBlur={() => finish(true)}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
      }}
    />
  );
}
