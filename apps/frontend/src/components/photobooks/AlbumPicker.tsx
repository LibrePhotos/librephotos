import type { UserAlbumInfo } from "@librephotos/api-client";
import { ScrollArea, Text, UnstyledButton } from "@mantine/core";
import { IconBook } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFetchUserAlbumsQuery } from "../../api_client/albums/hooks";
import { useAuth } from "../../hooks/useAuth";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { useListFailure } from "../common/useListFailure";
import { Tile } from "../Tile";
import classes from "./NewPhotoBook.module.css";

const THUMB = 56;

type Props = Readonly<{ onAlbum: (album: UserAlbumInfo) => void; onEmpty: () => void }>;

export function AlbumPicker({ onAlbum, onEmpty }: Props) {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const query = useFetchUserAlbumsQuery();
  const failure = useListFailure(query);
  const albums = (query.data ?? []).filter(album => album.owner.id === userId && album.photo_count > 0);
  return (
    <div>
      <Text size="sm" c="dimmed" mb="sm">
        {t("photoBooks.pickAlbum")}
      </Text>
      {query.isLoading ? (
        <PageLoader />
      ) : failure ? (
        <ErrorState failure={failure} compact />
      ) : (
        <ScrollArea.Autosize mah={360} type="auto" offsetScrollbars>
          <div className={classes.albums}>
            <UnstyledButton className={classes.album} onClick={onEmpty}>
              <span className={classes.emptyThumb}>
                <IconBook size={24} stroke={1.5} aria-hidden />
              </span>
              <span className={classes.albumText}>
                <Text size="sm" fw={600} lineClamp={1}>
                  {t("photoBooks.emptyBook")}
                </Text>
              </span>
            </UnstyledButton>
            {albums.map(album => (
              <UnstyledButton key={album.id} className={classes.album} onClick={() => onAlbum(album)}>
                <span className={classes.thumb}>
                  {album.cover_photo && (
                    <Tile
                      className={classes.thumbImage}
                      video={false}
                      width={THUMB}
                      height={THUMB}
                      image_hash={album.cover_photo.image_hash}
                    />
                  )}
                </span>
                <span className={classes.albumText}>
                  <Text size="sm" fw={600} lineClamp={1}>
                    {album.title}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t("photoBooks.photoCount", { count: album.photo_count })}
                  </Text>
                </span>
              </UnstyledButton>
            ))}
          </div>
        </ScrollArea.Autosize>
      )}
    </div>
  );
}
