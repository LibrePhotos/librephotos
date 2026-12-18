import { MOVIE_TITLE_POSITIONS, MOVIE_TITLE_SIZES, type MovieTitle } from "@librephotos/api-client";
import { PanelSection } from "@librephotos/photo-editor/controls/PanelSection";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { Stack, Textarea } from "@mantine/core";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { editTitle, trimTitle } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import classes from "./Inspector.module.css";
import { TITLE_SECONDS_SPEC } from "./specs";
import { useLiveEdit } from "./useLiveEdit";

function TitleTextField({ title, autoFocus }: Readonly<{ title: MovieTitle; autoFocus: boolean }>) {
  const { t } = useTranslation();
  const { commands } = useEditor();
  const [draft, setDraft] = useState(title.text);
  const [seen, setSeen] = useState(title.text);
  const live = useRef(false);
  if (seen !== title.text) {
    setSeen(title.text);
    if (draft !== title.text && draft.trim().length > 0) setDraft(title.text);
  }
  const finish = () => {
    if (!live.current) return;
    live.current = false;
    if (draft.trim().length === 0) {
      commands.cancel();
      setDraft(title.text);
    } else commands.end();
  };
  return (
    <Textarea
      autosize
      minRows={1}
      maxRows={4}
      maxLength={200}
      autoFocus={autoFocus}
      onFocus={event => {
        if (autoFocus) event.currentTarget.select();
      }}
      aria-label={t("movieEditor.titleText")}
      value={draft}
      onChange={event => {
        const text = event.currentTarget.value;
        setDraft(text);
        if (text.trim().length === 0) return;
        if (!live.current) {
          commands.begin();
          live.current = true;
        }
        commands.preview(document => editTitle(document, title.id, { text }));
      }}
      onBlur={finish}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" && live.current) {
          live.current = false;
          commands.cancel();
        }
        if ((event.key === "Enter" && !event.shiftKey) || event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export function TitleText({ title, autoFocus = false }: Readonly<{ title: MovieTitle; autoFocus?: boolean }>) {
  return <TitleTextField key={title.id} title={title} autoFocus={autoFocus} />;
}

export function TitleStyle({ title }: Readonly<{ title: MovieTitle }>) {
  const { t } = useTranslation();
  const { commands } = useEditor();
  return (
    <Stack gap="xs">
      <div className={classes.segments}>
        <Segmented<MovieTitle["size"]>
          aria-label={t("movieEditor.size")}
          value={title.size}
          onChange={size => commands.change(document => editTitle(document, title.id, { size }))}
          segments={MOVIE_TITLE_SIZES.map(size => ({ value: size, label: t(`movieEditor.titleSize.${size}`) }))}
        />
      </div>
      <div className={classes.segments}>
        <Segmented<MovieTitle["position"]>
          aria-label={t("movieEditor.position")}
          value={title.position}
          onChange={position => commands.change(document => editTitle(document, title.id, { position }))}
          segments={MOVIE_TITLE_POSITIONS.map(position => ({
            value: position,
            label: t(`movieEditor.titlePosition.${position}`),
          }))}
        />
      </div>
    </Stack>
  );
}

export function TitleDuration({ title }: Readonly<{ title: MovieTitle }>) {
  const { t } = useTranslation();
  const duration = useLiveEdit((document, value) => {
    const current = document.titles.find(other => other.id === title.id);
    return current === undefined ? document : trimTitle(document, title.id, "end", value - current.duration);
  }, 3);
  return (
    <ValueSlider
      label={t("movieEditor.duration")}
      spec={TITLE_SECONDS_SPEC}
      value={title.duration}
      unit="s"
      {...duration}
    />
  );
}

export function TitleInspector({ title }: Readonly<{ title: MovieTitle }>) {
  const { t } = useTranslation();
  return (
    <>
      <PanelSection title={t("movieEditor.text")}>
        <TitleText title={title} autoFocus={title.text === t("movieEditor.newTitle")} />
      </PanelSection>
      <PanelSection title={t("movieEditor.style")}>
        <TitleStyle title={title} />
      </PanelSection>
      <PanelSection title={t("movieEditor.trim")}>
        <TitleDuration title={title} />
      </PanelSection>
    </>
  );
}
