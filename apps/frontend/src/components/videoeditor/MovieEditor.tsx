import { Button, Center, Stack } from "@mantine/core";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../common/ErrorState";
import { FeatureBoundary, FeatureFallback } from "../common/FeatureBoundary";
import { PageLoader } from "../common/PageLoader";
import { ViewerDarkScope } from "../lightbox/ViewerDarkScope";
import { MovieWorkspace } from "./editor/MovieWorkspace";
import { useOpenedMovie } from "./editor/useOpenedMovie";
import classes from "./editor/Workspace.module.css";
import { retainSharedMediaReader } from "./shared/mediaReader";
import { useFullScreenEditor } from "./shared/useFullScreenEditor";

export type MovieEditorProps = Readonly<{ movieId: string; onClose: () => void }>;

function Loaded({ movieId, onClose }: MovieEditorProps) {
  const { t } = useTranslation();
  const { query, initial, reload } = useOpenedMovie(movieId);
  if (initial !== null) {
    return <MovieWorkspace movie={initial} latest={query.data ?? initial} reload={reload} onClose={onClose} />;
  }
  if (query.isError) {
    return (
      <Center className={classes.empty}>
        <Stack align="center" gap="xs">
          <ErrorState failure={{ onRetry: () => void query.refetch(), retrying: query.isFetching }} />
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t("movieEditor.back")}
          </Button>
        </Stack>
      </Center>
    );
  }
  return <PageLoader label={t("movieEditor.loading")} />;
}

export function MovieEditor({ movieId, onClose }: MovieEditorProps) {
  useFullScreenEditor();
  useEffect(() => retainSharedMediaReader(), []);
  return createPortal(
    <ViewerDarkScope className={classes.root}>
      <FeatureBoundary name="movieEditor" fallback={({ reset }) => <FeatureFallback reset={reset} />}>
        <Loaded key={movieId} movieId={movieId} onClose={onClose} />
      </FeatureBoundary>
    </ViewerDarkScope>,
    document.body
  );
}
