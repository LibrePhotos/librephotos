import { movieExportIsActive, type MovieSummary } from "@librephotos/api-client";
import { Menu, Progress, Tooltip } from "@mantine/core";
import { IconCopy, IconDownload, IconEdit, IconMovie, IconPlayerPlay, IconTrash } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import { ICON_SIZE } from "../../uiConstants";
import { formatDuration } from "../../util/exifFormat";
import { CollectionCard, collectionCardImageClass } from "../common/CollectionCard";
import { downloadPhotoFile } from "../lightbox/downloadPhotoFile";
import { editedOn, madeMovie } from "./madeMovie";
import { aspectRatioOf } from "./movieAspect";
import classes from "./MovieCard.module.css";

type Props = Readonly<{
  movie: MovieSummary;
  width: number;
  onRename: (movie: MovieSummary) => void;
  onDuplicate: (movie: MovieSummary) => void;
  onDelete: (movie: MovieSummary) => void;
}>;

function Cover({ movie, width }: Readonly<{ movie: MovieSummary; width: number }>) {
  const cover = movie.covers[0];
  if (!cover) return null;
  const version = cover.thumbnail_version > 0 ? `?v=${cover.thumbnail_version}` : "";
  return (
    <img
      className={collectionCardImageClass}
      src={`${mediaUrl.bigThumbnail(cover.image_hash)}${version}`}
      width={width}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

function ExportProgress({ progress }: Readonly<{ progress: number }>) {
  const { t } = useTranslation();
  const percent = Math.round(Math.min(100, Math.max(0, progress)));
  return (
    <div className={classes.progress}>
      <Progress
        className={classes.bar}
        value={percent}
        size={4}
        aria-label={t("movies.making")}
        classNames={{ root: classes.track }}
      />
      <span className={classes.percent}>{t("movies.percent", { percent })}</span>
    </div>
  );
}

export function MovieCard({ movie, width, onRename, onDuplicate, onDelete }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const active = movieExportIsActive(movie.export);
  const made = madeMovie(movie);
  const length = formatDuration(movie.duration) ?? "0:00";
  const date = editedOn(movie.updated_at);
  return (
    <CollectionCard
      title={movie.title}
      meta={active ? undefined : date === null ? length : `${length} · ${date}`}
      size={width}
      aspect={aspectRatioOf(movie.aspect)}
      media={movie.covers.length > 0 ? <Cover movie={movie} width={width} /> : undefined}
      placeholder={<IconMovie />}
      renderLink={props => <Link {...props} to="/movies/$id" params={{ id: movie.id }} />}
      footer={active ? <ExportProgress progress={movie.export.progress} /> : undefined}
      badges={
        <>
          <span className={classes.aspect}>{movie.aspect}</span>
          {made && (
            <Tooltip label={t("movies.madeHint")}>
              <span className={classes.aspect}>{t("movies.made")}</span>
            </Tooltip>
          )}
        </>
      }
      menuLabel={t("movies.actions", { title: movie.title })}
      menuShown
      menuItems={
        <>
          {made && (
            <>
              <Menu.Item
                leftSection={<IconPlayerPlay size={ICON_SIZE.menu} />}
                onClick={() => void navigate({ to: "/photo/$id", params: { id: made.photoId } })}
              >
                {t("movies.openVideo")}
              </Menu.Item>
              <Menu.Item
                leftSection={<IconDownload size={ICON_SIZE.menu} />}
                onClick={() => downloadPhotoFile(made.file)}
              >
                {t("movies.download")}
              </Menu.Item>
              <Menu.Divider />
            </>
          )}
          <Menu.Item leftSection={<IconEdit size={ICON_SIZE.menu} />} onClick={() => onRename(movie)}>
            {t("rename")}
          </Menu.Item>
          <Menu.Item leftSection={<IconCopy size={ICON_SIZE.menu} />} onClick={() => onDuplicate(movie)}>
            {t("movies.duplicate")}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item color="red" leftSection={<IconTrash size={ICON_SIZE.menu} />} onClick={() => onDelete(movie)}>
            {t("movies.delete")}
          </Menu.Item>
        </>
      }
    />
  );
}
