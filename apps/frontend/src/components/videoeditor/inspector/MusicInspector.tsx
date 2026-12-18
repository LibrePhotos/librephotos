import { PanelSection } from "@librephotos/photo-editor/controls/PanelSection";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { Button, FileButton, Group, Switch, Text } from "@mantine/core";
import { IconMusic, IconReplace, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { setMusic } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import { formatLength } from "../timeline/format";
import classes from "./Inspector.module.css";
import { MUSIC_VOLUME_SPEC } from "./specs";
import { useLiveEdit } from "./useLiveEdit";
import { MUSIC_ACCEPT, useMusicFile } from "./useMusicFile";

export function MusicVolume() {
  const { t } = useTranslation();
  const editor = useEditor();
  const volume = useLiveEdit((document, value) => setMusic(document, { volume: value / 100 }), 60);
  const music = editor.document.music;
  if (music === null) return null;
  return (
    <ValueSlider
      label={t("movieEditor.volume")}
      spec={MUSIC_VOLUME_SPEC}
      value={Math.round(music.volume * 100)}
      unit="%"
      {...volume}
    />
  );
}

export function FadeOut() {
  const { t } = useTranslation();
  const editor = useEditor();
  const music = editor.document.music;
  if (music === null) return null;
  return (
    <Switch
      label={t("movieEditor.fadeOut")}
      checked={music.fade_out}
      onChange={event => {
        const fade = event.currentTarget.checked;
        editor.commands.change(document => setMusic(document, { fade_out: fade }));
      }}
    />
  );
}

export function MusicFileButtons() {
  const { t } = useTranslation();
  const music = useMusicFile();
  return (
    <Group gap="xs" grow>
      <FileButton accept={MUSIC_ACCEPT} onChange={file => file !== null && music.choose(file)}>
        {props => (
          <Button {...props} variant="default" leftSection={<IconReplace size={16} />} loading={music.uploading}>
            {t("movieEditor.replace")}
          </Button>
        )}
      </FileButton>
      <Button variant="default" color="red" leftSection={<IconTrash size={16} />} onClick={music.drop}>
        {t("movieEditor.remove")}
      </Button>
    </Group>
  );
}

export function MusicInspector() {
  const { t } = useTranslation();
  const editor = useEditor();
  const file = editor.musicFile;
  return (
    <>
      <div className={classes.header}>
        <span className={classes.musicIcon}>
          <IconMusic size={20} />
        </span>
        <div className={classes.grow}>
          <Text fw={600} c="white" truncate>
            {file?.name ?? t("movieEditor.music")}
          </Text>
          {file !== null && (
            <Text size="xs" c="dimmed">
              {formatLength(file.duration)}
            </Text>
          )}
        </div>
      </div>
      <PanelSection title={t("movieEditor.sound")}>
        <MusicVolume />
        <div className={classes.gap} />
        <FadeOut />
      </PanelSection>
      <PanelSection title={t("movieEditor.file")}>
        <MusicFileButtons />
      </PanelSection>
    </>
  );
}
