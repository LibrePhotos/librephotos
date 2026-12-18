import { MOVIE_ASPECTS, MOVIE_SPEEDS, type MovieAspect, type MovieClip, type MovieFit } from "@librephotos/api-client";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { ActionIcon, Text } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { setAspect, setFit, setPhotoDuration, setSpeed, setVolume } from "../document/operations";
import { clipLength } from "../document/timeline";
import { useEditor } from "../editor/EditorContext";
import { DissolveSlider } from "../inspector/Inspector";
import { FadeOut, MusicVolume } from "../inspector/MusicInspector";
import { PHOTO_SECONDS_SPEC, VOLUME_SPEC } from "../inspector/specs";
import { TitleDuration, TitleStyle, TitleText } from "../inspector/TitleInspector";
import { useLiveEdit } from "../inspector/useLiveEdit";
import { pictureUrlOf } from "../shared/mediaReader";
import { seconds } from "../timeline/format";
import { closeOnEscape } from "./panelKeys";
import classes from "./Phone.module.css";
import { TOOL_LOOKS } from "./toolLooks";
import { cutNumbers, type PanelTool } from "./tools";

function ClipVolume({ clip }: Readonly<{ clip: MovieClip }>) {
  const { t } = useTranslation();
  const volume = useLiveEdit((document, value) => setVolume(document, clip.id, value / 100), 100);
  if (clip.kind !== "video") return null;
  return (
    <ValueSlider
      label={t("movieEditor.volume")}
      spec={VOLUME_SPEC}
      value={Math.round(clip.volume * 100)}
      unit="%"
      {...volume}
    />
  );
}

function PhotoDuration({ clip }: Readonly<{ clip: MovieClip }>) {
  const { t } = useTranslation();
  const duration = useLiveEdit((document, value) => setPhotoDuration(document, clip.id, value), 3);
  if (clip.kind !== "photo") return null;
  return (
    <ValueSlider
      label={t("movieEditor.duration")}
      spec={PHOTO_SECONDS_SPEC}
      value={clip.duration}
      unit="s"
      {...duration}
    />
  );
}

function Controls({ tool, clip }: Readonly<{ tool: PanelTool; clip: MovieClip | undefined }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { commands, document, selection } = editor;
  const title = selection.kind === "title" ? document.titles.find(other => other.id === selection.id) : undefined;
  switch (tool) {
    case "ratio":
      return (
        <div className={classes.segments}>
          <Segmented<MovieAspect>
            aria-label={t("movieEditor.aspect")}
            value={document.aspect}
            onChange={aspect => commands.change(current => setAspect(current, aspect))}
            segments={MOVIE_ASPECTS.map(aspect => ({ value: aspect, label: aspect }))}
          />
        </div>
      );
    case "speed":
      if (clip?.kind !== "video") return null;
      return (
        <div className={classes.segments}>
          <Segmented
            aria-label={t("movieEditor.speed")}
            value={String(clip.speed)}
            onChange={value => {
              const speed = MOVIE_SPEEDS.find(option => String(option) === value);
              if (speed !== undefined) commands.change(current => setSpeed(current, clip.id, speed));
            }}
            segments={MOVIE_SPEEDS.map(speed => ({ value: String(speed), label: `${speed}×` }))}
          />
        </div>
      );
    case "volume":
      return clip === undefined ? null : <ClipVolume clip={clip} />;
    case "duration":
      return clip === undefined ? null : <PhotoDuration clip={clip} />;
    case "frame":
      if (clip === undefined) return null;
      return (
        <div className={classes.segments}>
          <Segmented<MovieFit>
            aria-label={t("movieEditor.frame")}
            value={clip.fit}
            onChange={value => commands.change(current => setFit(current, clip.id, value))}
            segments={[
              { value: "fit", label: t("movieEditor.fit") },
              { value: "fill", label: t("movieEditor.fill") },
            ]}
          />
        </div>
      );
    case "dissolve":
      if (clip === undefined) return null;
      return clip.id === document.clips.at(-1)?.id ? (
        <Text size="sm" c="dimmed">
          {t("movieEditor.lastClipNoDissolve")}
        </Text>
      ) : (
        <DissolveSlider clipId={clip.id} />
      );
    case "titleEdit":
      return title === undefined ? null : <TitleText title={title} autoFocus />;
    case "titleStyle":
      return title === undefined ? null : <TitleStyle title={title} />;
    case "titleDuration":
      return title === undefined ? null : <TitleDuration title={title} />;
    case "cutDuration":
      return selection.kind === "cut" ? <DissolveSlider clipId={selection.clipId} /> : null;
    case "musicVolume":
      return <MusicVolume />;
    case "fadeOut":
      return <FadeOut />;
  }
}

export function ToolPanel({ tool, onDone }: Readonly<{ tool: PanelTool; onDone: () => void }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { selection, document, media } = editor;
  const clipId = selection.kind === "clips" ? selection.ids[0] : undefined;
  const clip = clipId === undefined ? undefined : document.clips.find(other => other.id === clipId);
  const entry = clip === undefined ? undefined : media[clip.photo_id];
  const cutId = selection.kind === "cut" ? selection.clipId : tool === "dissolve" ? clip?.id : undefined;
  const cut = cutId === undefined ? null : cutNumbers(document.clips, cutId);
  const cutText = cut === null ? null : t("movieEditor.cutBetween", { first: cut.first, second: cut.second });
  let heading: ReactNode = <Text fw={600}>{t(TOOL_LOOKS[tool].label)}</Text>;
  if (selection.kind === "cut") {
    heading = (
      <>
        <Text fw={600}>{t("movieEditor.dissolve")}</Text>
        {cutText !== null && <Text c="dimmed">{cutText}</Text>}
      </>
    );
  }
  if (clip !== undefined) {
    heading = (
      <>
        {entry !== undefined && <img className={classes.panelThumb} src={pictureUrlOf(entry)} alt="" />}
        <Text fw={600} c="white">
          {t(TOOL_LOOKS[tool].label)}
        </Text>
        <Text c="dimmed">{cutText ?? seconds(clipLength(clip))}</Text>
      </>
    );
  }
  return (
    <div
      className={classes.panel}
      role="region"
      aria-label={t(TOOL_LOOKS[tool].label)}
      onKeyDownCapture={closeOnEscape(onDone)}
    >
      <div className={classes.panelHead}>
        {heading}
        <span className={classes.spacer} />
        <ActionIcon variant="subtle" color="gray" size={44} aria-label={t("movieEditor.done")} onClick={onDone}>
          <IconCheck size={24} />
        </ActionIcon>
      </div>
      <div className={classes.panelBody}>
        <Controls tool={tool} clip={clip} />
      </div>
    </div>
  );
}
