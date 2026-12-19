import { PanelSection } from "@librephotos/photo-editor/controls/PanelSection";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { ActionIcon, Button, Group, Text, Tooltip } from "@mantine/core";
import { IconArrowsLeftRight, IconLetterA, IconTrash } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { setDissolve } from "../document/operations";
import { clipLength } from "../document/timeline";
import { deleteSelection } from "../editor/commands";
import { useEditor } from "../editor/EditorContext";
import { NOTHING } from "../editor/selection";
import { pictureUrlOf } from "../shared/mediaReader";
import { clipName, mediaMissing } from "../timeline/clipName";
import { formatLength, seconds } from "../timeline/format";
import { AspectMenu } from "../topbar/AspectMenu";
import { ClipInspector } from "./ClipInspector";
import classes from "./Inspector.module.css";
import { MusicInspector } from "./MusicInspector";
import { DISSOLVE_SPEC } from "./specs";
import { TitleInspector } from "./TitleInspector";
import { useLiveEdit } from "./useLiveEdit";

function Header({ picture, title, detail }: Readonly<{ picture: ReactNode; title: string; detail: string }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  return (
    <div className={classes.header}>
      {picture}
      <div className={classes.grow}>
        <Text fw={600} c="white" truncate>
          {title}
        </Text>
        <Text size="xs" c="dimmed" truncate>
          {detail}
        </Text>
      </div>
      <Tooltip label={`${t("movieEditor.delete")} (Delete)`}>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={t("movieEditor.delete")}
          onClick={() =>
            editor.commands.change(document => deleteSelection(document, editor.selection).document, NOTHING)
          }
        >
          <IconTrash size={18} />
        </ActionIcon>
      </Tooltip>
    </div>
  );
}

export function DissolveSlider({ clipId }: Readonly<{ clipId: string }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const clip = editor.document.clips.find(other => other.id === clipId);
  const dissolve = useLiveEdit((document, value) => setDissolve(document, clipId, value), 0.5);
  if (clip === undefined) return null;
  return (
    <ValueSlider label={t("movieEditor.duration")} spec={DISSOLVE_SPEC} value={clip.dissolve} unit="s" {...dissolve} />
  );
}

function CutInspector({ clipId }: Readonly<{ clipId: string }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const index = editor.document.clips.findIndex(clip => clip.id === clipId);
  return (
    <>
      <div className={classes.header}>
        <span className={classes.cutIcon}>
          <IconArrowsLeftRight size={20} />
        </span>
        <div className={classes.grow}>
          <Text fw={600} c="white">
            {t("movieEditor.dissolve")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("movieEditor.cutBetween", { first: index + 1, second: index + 2 })}
          </Text>
        </div>
      </div>
      <PanelSection title={t("movieEditor.dissolve")}>
        <DissolveSlider clipId={clipId} />
        <Button
          mt="sm"
          fullWidth
          variant="default"
          leftSection={<IconTrash size={16} />}
          onClick={() => editor.commands.change(document => setDissolve(document, clipId, 0), NOTHING)}
        >
          {t("movieEditor.removeDissolve")}
        </Button>
      </PanelSection>
    </>
  );
}

function MovieInspector() {
  const { t } = useTranslation();
  const editor = useEditor();
  return (
    <PanelSection title={t("movieEditor.movie")}>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t("movieEditor.clipCount", { count: editor.document.clips.length })}
        </Text>
        <Text size="sm" fw={600}>
          {formatLength(editor.timeline.total)}
        </Text>
      </Group>
      <Group justify="space-between" mt="xs">
        <Text size="sm" c="dimmed">
          {t("movieEditor.aspect")}
        </Text>
        <AspectMenu compact />
      </Group>
    </PanelSection>
  );
}

export function Inspector() {
  const { t } = useTranslation();
  const editor = useEditor();
  const { selection, document, media } = editor;
  let body: ReactNode = <MovieInspector />;
  if (selection.kind === "clips" && selection.ids.length === 1) {
    const index = document.clips.findIndex(clip => clip.id === selection.ids[0]);
    const clip = document.clips[index];
    const entry = clip === undefined ? undefined : media[clip.photo_id];
    const number = t("movieEditor.clipNumber", { index: index + 1 });
    if (clip !== undefined && mediaMissing(entry)) {
      body = (
        <Header
          picture={null}
          title={t("movieEditor.missingClip", { index: index + 1 })}
          detail={t("movieEditor.missing")}
        />
      );
    } else if (clip !== undefined) {
      body = (
        <>
          <Header
            picture={entry !== undefined ? <img className={classes.thumb} src={pictureUrlOf(entry)} alt="" /> : null}
            title={clipName(entry) ?? number}
            detail={[
              clipName(entry) === null ? null : number,
              clip.kind === "video" ? t("movieEditor.video") : t("movieEditor.photo"),
              seconds(clipLength(clip)),
            ]
              .filter(part => part !== null)
              .join(" · ")}
          />
          <ClipInspector key={clip.id} clip={clip} />
        </>
      );
    }
  } else if (selection.kind === "clips") {
    body = <Header picture={null} title={t("movieEditor.clipCount", { count: selection.ids.length })} detail="" />;
  } else if (selection.kind === "title") {
    const title = document.titles.find(other => other.id === selection.id);
    if (title !== undefined) {
      body = (
        <>
          <Header
            picture={
              <span className={classes.titleIcon}>
                <IconLetterA size={20} />
              </span>
            }
            title={title.text}
            detail={`${t("movieEditor.title")} · ${seconds(title.duration)}`}
          />
          <TitleInspector key={title.id} title={title} />
        </>
      );
    }
  } else if (selection.kind === "music") body = <MusicInspector />;
  else if (selection.kind === "cut") body = <CutInspector clipId={selection.clipId} />;
  return (
    <aside className={classes.inspector} aria-label={t("movieEditor.inspector")}>
      {body}
    </aside>
  );
}
