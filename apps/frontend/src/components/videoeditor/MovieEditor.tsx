import { useMovieQuery, type Movie } from "@librephotos/api-client";
import { Button, Center, Stack } from "@mantine/core";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../common/ErrorState";
import { FeatureBoundary, FeatureFallback } from "../common/FeatureBoundary";
import { PageLoader } from "../common/PageLoader";
import { ViewerDarkScope } from "../lightbox/ViewerDarkScope";
import { MovieWorkspace } from "./editor/MovieWorkspace";
import classes from "./editor/Workspace.module.css";

export type MovieEditorProps = Readonly<{ movieId: string; onClose: () => void }>;

function Loaded({ movieId, onClose }: MovieEditorProps) {
  const { t } = useTranslation();
  const query = useMovieQuery(movieId);
  const [initial, setInitial] = useState<Movie | null>(null);
  const reload = useCallback(async () => {
    const answer = await query.refetch();
    return answer.data ?? null;
  }, [query]);
  if (initial === null && query.data !== undefined && query.isFetchedAfterMount) setInitial(query.data);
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
  return (
    <ViewerDarkScope className={classes.root}>
      <FeatureBoundary name="movieEditor" fallback={({ reset }) => <FeatureFallback reset={reset} />}>
        <Loaded key={movieId} movieId={movieId} onClose={onClose} />
      </FeatureBoundary>
    </ViewerDarkScope>
  );
}
