import { usePhotoBooksQuery, type PhotoBookSummary } from "@librephotos/api-client";
import { Skeleton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconBook } from "@tabler/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { useListFailure } from "../common/useListFailure";
import { PageBody } from "../PageBody";
import { PageHeader } from "../PageHeader";
import { NewPhotoBookButton } from "./NewPhotoBookButton";
import { NewPhotoBookModal } from "./NewPhotoBookModal";
import { DeletePhotoBookModal, RenamePhotoBookModal } from "./PhotoBookDialogs";
import { PhotoBookGrid } from "./PhotoBookGrid";
import classes from "./PhotoBookGrid.module.css";
import { useDuplicatePhotoBook } from "./useDuplicatePhotoBook";

function LoadingGrid() {
  return (
    <div className={classes.grid} aria-hidden>
      {[1, 2, 3, 4].map(key => (
        <Skeleton key={key} className={classes.loading} radius={12} />
      ))}
    </div>
  );
}

export function PhotoBooksPage() {
  const { t } = useTranslation();
  const query = usePhotoBooksQuery();
  const failure = useListFailure(query);
  const books = query.data;
  const onDuplicate = useDuplicatePhotoBook();
  const [creating, create] = useDisclosure(false);
  const [renaming, setRenaming] = useState<PhotoBookSummary | null>(null);
  const [deleting, setDeleting] = useState<PhotoBookSummary | null>(null);
  const hasBooks = books !== undefined && books.length > 0;

  return (
    <>
      <PageHeader
        title={t("photoBooks.title")}
        subtitle={hasBooks ? t("photoBooks.count", { count: books.length }) : undefined}
        loading={query.isFetching && !query.isLoading}
        actions={hasBooks ? <NewPhotoBookButton onClick={create.open} /> : null}
      />
      <PageBody pt={12}>
        {query.isLoading ? (
          <LoadingGrid />
        ) : failure ? (
          <ErrorState failure={failure} />
        ) : !hasBooks ? (
          <EmptyState
            icon={<IconBook />}
            title={t("photoBooks.empty")}
            description=""
            actionLabel={t("photoBooks.new")}
            onAction={create.open}
          />
        ) : (
          <PhotoBookGrid
            books={books}
            onNew={create.open}
            onRename={setRenaming}
            onDuplicate={onDuplicate}
            onDelete={setDeleting}
          />
        )}
      </PageBody>
      <NewPhotoBookModal opened={creating} onClose={create.close} source={null} />
      <RenamePhotoBookModal book={renaming} onClose={() => setRenaming(null)} />
      <DeletePhotoBookModal book={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
