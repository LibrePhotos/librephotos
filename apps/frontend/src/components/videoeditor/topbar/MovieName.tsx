import { TextInput, UnstyledButton } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditor } from "../editor/EditorContext";
import classes from "./TopBar.module.css";

export function MovieName() {
  const { t } = useTranslation();
  const editor = useEditor();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <UnstyledButton
        className={classes.name}
        onClick={() => setDraft(editor.title)}
        aria-label={t("movieEditor.rename")}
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
      aria-label={t("movieEditor.rename")}
      classNames={{ input: classes.nameInput }}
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
