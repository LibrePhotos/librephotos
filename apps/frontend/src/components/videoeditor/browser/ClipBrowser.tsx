import { Button, FileButton, Text } from "@mantine/core";
import { IconMusic } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditor } from "../editor/EditorContext";
import { FadeOut, MusicFileButtons, MusicVolume } from "../inspector/MusicInspector";
import { MUSIC_ACCEPT, useMusicFile } from "../inspector/useMusicFile";
import { useMusicPeaks } from "../shared/usePeaks";
import { Waveform } from "../shared/Waveform";
import classes from "./Library.module.css";
import { LibraryGrid, pickWith } from "./LibraryGrid";
import { LibrarySearch, LibraryTabs, type BrowserTab } from "./LibraryTabs";
import { usageOf } from "./usage";
import { useDebounced } from "./useDebounced";

function MusicPane() {
  const { t } = useTranslation();
  const editor = useEditor();
  const music = useMusicFile();
  const peaks = useMusicPeaks(editor.musicUrl, editor.musicFile?.duration ?? null);
  if (editor.musicFile === null || editor.document.music === null) {
    return (
      <div className={classes.musicPane}>
        <FileButton accept={MUSIC_ACCEPT} onChange={file => file !== null && music.choose(file)}>
          {props => (
            <Button {...props} variant="light" leftSection={<IconMusic size={16} />} loading={music.uploading}>
              {t("movieEditor.chooseMusic")}
            </Button>
          )}
        </FileButton>
      </div>
    );
  }
  return (
    <div className={classes.musicPane}>
      <Text fw={600} c="white" truncate>
        {editor.musicFile.name}
      </Text>
      <div className={classes.musicWave}>
        <Waveform peaks={peaks} width={270} height={46} />
      </div>
      <MusicVolume />
      <FadeOut />
      <MusicFileButtons />
    </div>
  );
}

export function ClipBrowser() {
  const { t } = useTranslation();
  const editor = useEditor();
  const [tab, setTab] = useState<BrowserTab>("videos");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const search = useDebounced(term, 300);
  const usage = useMemo(() => usageOf(editor.document, editor.media), [editor.document, editor.media]);
  const add = (ids: readonly string[]) => {
    void editor.addPhotos(ids);
    setPicked([]);
  };
  return (
    <section className={classes.browser} aria-label={t("movieEditor.library")}>
      <div className={classes.browserHead}>
        <LibraryTabs
          tab={tab}
          onTab={next => {
            setTab(next);
            setPicked([]);
          }}
          withMusic
        />
        {tab !== "music" && <LibrarySearch value={term} onChange={setTerm} />}
      </div>
      <div className={classes.browserBody}>
        {tab === "music" ? (
          <MusicPane />
        ) : (
          <LibraryGrid
            kind={tab}
            term={search}
            picked={picked}
            numbered={false}
            showAdd
            usage={usage}
            onPick={(item, event, items) => setPicked(current => pickWith(current, item, event, items, false))}
            onAdd={items => add(items.map(item => item.id))}
          />
        )}
      </div>
    </section>
  );
}
