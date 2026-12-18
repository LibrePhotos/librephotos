import { ApiError } from "@librephotos/api-client";
import { Button, Center, Stack } from "@mantine/core";
import { IconBook2 } from "@tabler/icons-react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { FeatureBoundary, FeatureFallback } from "../common/FeatureBoundary";
import { PageLoader } from "../common/PageLoader";
import { ViewerDarkScope } from "../lightbox/ViewerDarkScope";
import { BOOK_EDITOR, FULL_SCREEN_EDITOR } from "../shortcuts/fullScreenEditor";
import editorClasses from "../videoeditor/editor/Workspace.module.css";
import { useFullScreenEditor } from "../videoeditor/shared/useFullScreenEditor";
import { BookWorkspace } from "./workspace/BookWorkspace";
import { DarkPortals } from "./workspace/DarkPortals";
import { useOpenedBook } from "./workspace/useOpenedBook";

export type BookEditorProps = Readonly<{ bookId: string; onClose: () => void }>;

function Loaded({ bookId, onClose }: BookEditorProps): ReactNode {
  const { t } = useTranslation();
  const { query, initial, reload } = useOpenedBook(bookId);
  if (initial !== null) return <BookWorkspace book={initial} reload={reload} onClose={onClose} />;
  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <Center className={editorClasses.empty}>
        <EmptyState
          icon={<IconBook2 size={40} stroke={1.5} />}
          title={t("photoBookEditor.notFound")}
          description={t("photoBookEditor.notFoundHint")}
          actionLabel={t("photoBooks.title")}
          actionLink="/photo-books"
        />
      </Center>
    );
  }
  if (query.isError) {
    return (
      <Center className={editorClasses.empty}>
        <Stack align="center" gap="xs">
          <ErrorState failure={{ onRetry: () => void query.refetch(), retrying: query.isFetching }} />
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t("photoBookEditor.back")}
          </Button>
        </Stack>
      </Center>
    );
  }
  return <PageLoader label={t("photoBookEditor.loading")} />;
}

function useBookEditorMark(): void {
  useEffect(() => {
    document.body.setAttribute(FULL_SCREEN_EDITOR, BOOK_EDITOR);
  }, []);
}

export function BookEditor({ bookId, onClose }: BookEditorProps): ReactNode {
  useFullScreenEditor();
  useBookEditorMark();
  return createPortal(
    <ViewerDarkScope className={editorClasses.root}>
      <DarkPortals>
        <FeatureBoundary name="photoBookEditor" fallback={({ reset }) => <FeatureFallback reset={reset} />}>
          <Loaded key={bookId} bookId={bookId} onClose={onClose} />
        </FeatureBoundary>
      </DarkPortals>
    </ViewerDarkScope>,
    document.body
  );
}
