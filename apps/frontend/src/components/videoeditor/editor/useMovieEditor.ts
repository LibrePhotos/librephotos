import {
  endpoints,
  useApiClient,
  type Movie,
  type MovieDocument,
  type MovieMediaMap,
  type MovieMusicFile,
} from "@librephotos/api-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appendClips, insertClips, type NewClip } from "../document/operations";
import { buildTimeline } from "../document/timeline";
import { canRedo, canUndo } from "../history/history";
import { useEditorHistory } from "../history/useEditorHistory";
import { movieSaver } from "../persistence/saveOutcome";
import { useMovieAutosave } from "../persistence/useMovieAutosave";
import { useMovieEngine } from "../playback/useMovieEngine";
import { clipsSelection, NOTHING, validSelection, type Selection } from "./selection";
import { useSkimming } from "./useSkimming";

export type AddResult = Readonly<{ added: number; refused: number }>;

export function useMovieEditor(movie: Movie, reload: () => Promise<Movie | null>) {
  const client = useApiClient();
  const [history, commands] = useEditorHistory<MovieDocument, Selection>(movie.document, NOTHING);
  const document = history.present.document;
  const selection = validSelection(document, history.present.selection);
  const timeline = useMemo(() => buildTimeline(document), [document]);
  const [title, setTitle] = useState(movie.title);
  const [media, setMedia] = useState<MovieMediaMap>(movie.media);
  const [musicFile, setMusicFile] = useState<MovieMusicFile | null>(movie.music_file);
  const [musicVersion, setMusicVersion] = useState(0);
  const musicUrl =
    musicFile === null ? null : `${endpoints.movieMusicUrl(client, movie.id)}?v=${musicVersion}-${musicFile.name}`;
  const engine = useMovieEngine({ document, media, musicUrl });
  const save = useMovieAutosave(movieSaver(client, movie.id), movie.version);
  const skimming = useSkimming(engine);

  const gesture = history.gesture !== null;
  const sent = useRef({ document: movie.document, title: movie.title });
  useEffect(() => {
    if (gesture) return;
    if (sent.current.document === document && sent.current.title === title) return;
    sent.current = { document, title };
    save.autosave.edit({ title, document });
  }, [document, title, gesture, save.autosave]);

  const latest = useRef({ document, media });
  useEffect(() => {
    latest.current = { document, media };
  });

  const addPhotos = useCallback(
    async (photoIds: readonly string[], at?: number): Promise<AddResult> => {
      if (photoIds.length === 0) return { added: 0, refused: 0 };
      const missing = photoIds.filter(id => latest.current.media[id] === undefined);
      let known = latest.current.media;
      if (missing.length > 0) {
        const answer = await endpoints.fetchMovieMedia(client, [...new Set(missing)]);
        known = { ...latest.current.media, ...answer.media };
        latest.current = { ...latest.current, media: known };
        setMedia(known);
      }
      const entries: NewClip[] = photoIds.flatMap(photoId => {
        const entry = known[photoId];
        return entry === undefined ? [] : [{ photoId, media: entry }];
      });
      const current = latest.current.document;
      const result = at === undefined ? appendClips(current, entries) : insertClips(current, at, entries);
      if (result.ids.length > 0) commands.change(() => result.document, clipsSelection(result.ids));
      return { added: result.ids.length, refused: photoIds.length - result.ids.length };
    },
    [client, commands]
  );

  const musicChanged = useCallback((file: MovieMusicFile | null) => {
    setMusicFile(file);
    setMusicVersion(version => version + 1);
  }, []);

  const reloadFromServer = useCallback(async () => {
    const fresh = await reload();
    if (fresh === null) return;
    sent.current = { document: fresh.document, title: fresh.title };
    commands.reset(fresh.document, NOTHING);
    setTitle(fresh.title);
    setMedia(fresh.media);
    musicChanged(fresh.music_file);
    save.autosave.reloaded({ title: fresh.title, document: fresh.document }, fresh.version);
  }, [reload, commands, musicChanged, save.autosave]);

  return {
    movieId: movie.id,
    document,
    selection,
    timeline,
    commands,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    gesture,
    title,
    rename: setTitle,
    media,
    musicFile,
    musicUrl,
    musicChanged,
    engine,
    save,
    skimming,
    addPhotos,
    reloadFromServer,
  };
}

export type MovieEditorModel = ReturnType<typeof useMovieEditor>;
