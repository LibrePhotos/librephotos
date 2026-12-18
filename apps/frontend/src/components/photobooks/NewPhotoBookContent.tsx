import type { UserAlbumInfo } from "@librephotos/api-client";
import { DateTime } from "luxon";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchUserAlbumQuery } from "../../api_client/albums/hooks";
import { useAuth } from "../../hooks/useAuth";
import { parsePhotoTimestamp } from "../../util/dateUtils";
import { PageLoader } from "../common/PageLoader";
import { defaultMovieTitle } from "../movies/movieDraft";
import { useGroupedPhotos } from "../photolist/useGroupedPhotos";
import { AlbumPicker } from "./AlbumPicker";
import { bookPhotos, type BookSource } from "./bookSources";
import { NewPhotoBookForm } from "./NewPhotoBookForm";

export function defaultBookTitle(source: BookSource, fallback: string): string {
  if (source.name !== null && source.name.trim().length > 0) return source.name.trim();
  const dated = source.photos.some(photo => typeof photo.date === "string" && parsePhotoTimestamp(photo.date).isValid);
  if (!dated) return fallback;
  return defaultMovieTitle(
    source.photos.map(photo => ({ id: photo.id, date: photo.date })),
    DateTime.now()
  );
}

type Done = Readonly<{ onCancel: () => void; onCreated: (bookId: string) => void }>;

function SourceForm({ source, onCancel, onCreated }: Done & Readonly<{ source: BookSource }>) {
  const { t } = useTranslation();
  return (
    <NewPhotoBookForm
      source={source}
      defaultTitle={defaultBookTitle(source, t("photoBooks.untitled"))}
      onCancel={onCancel}
      onCreated={onCreated}
    />
  );
}

function AlbumForm({ album, ...done }: Done & Readonly<{ album: UserAlbumInfo }>) {
  const { userId } = useAuth();
  const { data, isLoading } = useFetchUserAlbumQuery(String(album.id));
  const { photosFlat } = useGroupedPhotos(data?.grouped_photos);
  if (isLoading || !data) return <PageLoader />;
  return (
    <SourceForm
      source={{ name: album.title, photos: bookPhotos(photosFlat, userId), albumId: String(album.id) }}
      {...done}
    />
  );
}

const EMPTY: BookSource = { name: null, photos: [] };

type Props = Done & Readonly<{ source: BookSource | null }>;

export function NewPhotoBookContent({ source, ...done }: Props) {
  const [album, setAlbum] = useState<UserAlbumInfo | null>(null);
  const [empty, setEmpty] = useState(false);
  if (source !== null) return <SourceForm source={source} {...done} />;
  if (empty) return <SourceForm source={EMPTY} {...done} />;
  if (album !== null) return <AlbumForm album={album} {...done} />;
  return <AlbumPicker onAlbum={setAlbum} onEmpty={() => setEmpty(true)} />;
}
