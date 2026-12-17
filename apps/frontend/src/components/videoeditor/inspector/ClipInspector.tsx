import { MOVIE_SPEEDS, type MovieClip, type MovieFit } from "@librephotos/api-client";
import { PanelSection } from "@librephotos/photo-editor/controls/PanelSection";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import { IconVolume, IconVolumeOff } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { setFit, setPhotoDuration, setSpeed, setVideoRange, setVolume } from "../document/operations";
import { sourceDurationOf } from "../editor/commands";
import { useEditor } from "../editor/EditorContext";
import classes from "./Inspector.module.css";
import { PHOTO_SECONDS_SPEC, VOLUME_SPEC } from "./specs";
import { TimeField } from "./TimeField";
import { useLiveEdit } from "./useLiveEdit";

export function FrameSection({ clip }: Readonly<{ clip: MovieClip }>) {
  const { t } = useTranslation();
  const { commands } = useEditor();
  return (
    <PanelSection title={t("movieEditor.frame")}>
      <div className={classes.segments}>
        <Segmented<MovieFit>
          value={clip.fit}
          aria-label={t("movieEditor.frame")}
          onChange={value => commands.change(document => setFit(document, clip.id, value))}
          segments={[
            { value: "fit", label: t("movieEditor.fit") },
            { value: "fill", label: t("movieEditor.fill") },
          ]}
        />
      </div>
    </PanelSection>
  );
}

function VideoSections({ clip }: Readonly<{ clip: Extract<MovieClip, { kind: "video" }> }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const volume = useLiveEdit((document, value) => setVolume(document, clip.id, value / 100), 100);
  const duration = sourceDurationOf(editor.media, clip);
  const muted = clip.volume === 0;
  return (
    <>
      <PanelSection title={t("movieEditor.speed")}>
        <div className={classes.segments}>
          <Segmented
            value={String(clip.speed)}
            aria-label={t("movieEditor.speed")}
            onChange={value => {
              const speed = MOVIE_SPEEDS.find(option => String(option) === value);
              if (speed !== undefined) editor.commands.change(document => setSpeed(document, clip.id, speed));
            }}
            segments={MOVIE_SPEEDS.map(speed => ({ value: String(speed), label: `${speed}×` }))}
          />
        </div>
      </PanelSection>
      <PanelSection title={t("movieEditor.sound")}>
        <Group gap="xs" wrap="nowrap" align="flex-end">
          <Tooltip label={muted ? t("movieEditor.unmute") : t("movieEditor.mute")}>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={muted ? t("movieEditor.unmute") : t("movieEditor.mute")}
              aria-pressed={muted}
              onClick={() => editor.commands.change(document => setVolume(document, clip.id, muted ? 1 : 0))}
            >
              {muted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
            </ActionIcon>
          </Tooltip>
          <div className={classes.grow}>
            <ValueSlider
              label={t("movieEditor.volume")}
              spec={VOLUME_SPEC}
              value={Math.round(clip.volume * 100)}
              unit="%"
              {...volume}
            />
          </div>
        </Group>
      </PanelSection>
      <FrameSection clip={clip} />
      <PanelSection title={t("movieEditor.trim")}>
        <Group gap="xs" grow wrap="nowrap">
          <TimeField
            label={t("movieEditor.in")}
            value={clip.start}
            onSet={value =>
              editor.commands.change(document => setVideoRange(document, clip.id, value, clip.end, duration))
            }
          />
          <TimeField
            label={t("movieEditor.out")}
            value={clip.end}
            onSet={value =>
              editor.commands.change(document => setVideoRange(document, clip.id, clip.start, value, duration))
            }
          />
        </Group>
      </PanelSection>
    </>
  );
}

function PhotoSections({ clip }: Readonly<{ clip: Extract<MovieClip, { kind: "photo" }> }>) {
  const { t } = useTranslation();
  const duration = useLiveEdit((document, value) => setPhotoDuration(document, clip.id, value), 3);
  return (
    <>
      <PanelSection title={t("movieEditor.trim")}>
        <ValueSlider
          label={t("movieEditor.duration")}
          spec={PHOTO_SECONDS_SPEC}
          value={clip.duration}
          unit="s"
          {...duration}
        />
      </PanelSection>
      <FrameSection clip={clip} />
    </>
  );
}

export function ClipInspector({ clip }: Readonly<{ clip: MovieClip }>) {
  return clip.kind === "video" ? <VideoSections clip={clip} /> : <PhotoSections clip={clip} />;
}
