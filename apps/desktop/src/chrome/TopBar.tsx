import {
  IconAppWindow,
  IconArchive,
  IconArchiveOff,
  IconArrowBackUp,
  IconArrowLeft,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconCopy,
  IconDotsVertical,
  IconEraser,
  IconExternalLink,
  IconFileExport,
  IconEye,
  IconEyeOff,
  IconFolderOpen,
  IconFolderPlus,
  IconLibraryPlus,
  IconInfoCircle,
  IconInfoCircleFilled,
  IconKeyboard,
  IconPhotoEdit,
  IconPhotoPlus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconRotate2,
  IconRotateClockwise2,
  IconStar,
  IconStarFilled,
  IconTextRecognition,
  IconTrash,
  IconUpload,
  IconZoomIn,
  IconZoomOut,
  IconZoomReset,
} from "@tabler/icons-react";
import { useT } from "../i18n";
import type { FileEntry } from "../ipc";
import { formatShortDate } from "../lib/format";
import { useImageInfo } from "../lib/infoCache";
import { useZoomPercent } from "../lib/zoomStore";
import { serverPhotoName, useServerPhoto } from "../viewer/serverPhoto";
import { useServerTrashable } from "../viewer/serverTrash";
import { isServerEntry, type ServerEntry, type ViewerSource } from "../viewer/source";
import type { Notify } from "./Overlays";
import { useServerMenu } from "./server/serverMenu";
import { IconButton } from "../ui/IconButton";
import { Logo } from "../ui/Logo";
import { Menu, type MenuItem } from "../ui/Menu";
import { SLIDESHOW_SECONDS } from "../db/preferences";
import { useSlideshowProgress } from "../stage/slideshowClock";
import "./TopBar.css";
import { isMac, shortcut } from "../platform";

export { IconButton };

export type TopBarActions = {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  toggleActual(): void;
  rotate(clockwise: boolean): void;
  remove(): void;
  copy(): void;
  edit?: () => void;
  exportCopy?: () => void;
  reveal(): void;
  toggleInfo(): void;
  toggleLiveText(): void;
  slideshow(): void;
  toggleFullscreen(): void;
  open(): void;
  setDefaultViewer(): void;
  clearCache(): void;
  library(): void;
  addFolderToLibrary?: () => void;
  addToAlbum?: () => void;
  localFlags?: LocalFlags;
  uploadToServer?: () => void;
  openInWeb?: () => void;
  toggleFavorite(): void;
  shortcuts(): void;
  pauseSlideshow(): void;
  setSlideshowSeconds(seconds: number): void;
  notify: Notify;
  openSource(source: ViewerSource): void;
};

export type LocalFlags = { hidden: boolean; archived: boolean; trashed: boolean; toggleHidden(): void; toggleArchived(): void };

function localFlagItems(flags: LocalFlags | undefined, t: ReturnType<typeof useT>): MenuItem[] {
  if (!flags || flags.trashed) return [];
  return [
    {
      icon: flags.hidden ? IconEye : IconEyeOff,
      label: flags.hidden ? t("lightbox.toolbar.showPhoto") : t("lightbox.toolbar.hidePhoto"),
      onSelect: flags.toggleHidden,
      testId: "viewer-hide",
    },
    {
      icon: flags.archived ? IconArchiveOff : IconArchive,
      label: flags.archived ? t("lightbox.toolbar.unarchivePhoto") : t("lightbox.toolbar.archivePhoto"),
      onSelect: flags.toggleArchived,
      testId: "viewer-archive",
    },
  ];
}

export type RunningSlideshow = { paused: boolean; seconds: number };

type Props = {
  file: FileEntry | null;
  index: number;
  count: number;
  infoOpen: boolean;
  fullscreen: boolean;
  favorite: boolean | null;
  slideshow: RunningSlideshow | null;
  linked: ServerEntry | null;
  liveText: boolean | null;
  actions: TopBarActions;
  onPointerEnter(): void;
  onPointerLeave(): void;
};

function ZoomReadout({ onClick, disabled }: { onClick(): void; disabled: boolean }) {
  const t = useT();
  const percent = useZoomPercent();
  return (
    <button
      type="button"
      className="zoom-readout"
      aria-label={t("topbar.toggleZoom")}
      data-tip={`${t("keys.fitOrActual")}  Z`}
      disabled={disabled || percent === null}
      onClick={onClick}
    >
      {percent === null ? "–" : `${percent}%`}
    </button>
  );
}

const RING_RADIUS = 19;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function SlideshowControls({ slideshow, actions }: { slideshow: RunningSlideshow; actions: TopBarActions }) {
  const t = useT();
  const progress = useSlideshowProgress();
  return (
    <div className="slideshow-controls" role="group" aria-label={t("lightbox.controls.slideshow")}>
      <select
        className="slideshow-interval"
        aria-label={t("usersettings.look.slideshow")}
        value={slideshow.seconds}
        onChange={e => {
          actions.setSlideshowSeconds(Number(e.target.value));
          e.target.blur();
        }}
      >
        {SLIDESHOW_SECONDS.map(s => (
          <option key={s} value={s}>
            {t("topbar.secondsShort", { count: s })}
          </option>
        ))}
      </select>
      <div className="slideshow-ring">
        <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
          <circle className="slideshow-ring-track" cx="20" cy="20" r={RING_RADIUS} fill="none" strokeWidth="2" />
          <circle
            className="slideshow-ring-value"
            cx="20"
            cy="20"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="2"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - progress)}
          />
        </svg>
        <IconButton
          icon={slideshow.paused ? IconPlayerPlay : IconPlayerPause}
          label={slideshow.paused ? t("publicalbum.playSlideshow") : t("topbar.pauseSlideshow")}
          shortcut={t("keys.space")}
          onClick={actions.pauseSlideshow}
        />
      </div>
    </div>
  );
}

function Title({ file, index, count }: { file: FileEntry | null; index: number; count: number }) {
  const t = useT();
  const server = isServerEntry(file);
  const info = useImageInfo(server ? null : file);
  const remote = useServerPhoto(server ? file : null);
  if (!file) {
    return (
      <div className="topbar-title brand">
        <Logo size={24} />
        <span className="topbar-name">{t("sidemenu.name")}</span>
      </div>
    );
  }
  const photo = remote.status === "ready" ? remote.data.photo : null;
  const takenAt = photo ? photo.exif_timestamp?.slice(0, 19) : info.status === "ready" ? info.info.takenAt : null;
  const taken = takenAt ? formatShortDate(takenAt) : null;
  const name = photo ? serverPhotoName(photo, file.name) : file.name;
  return (
    <div className="topbar-title">
      <span className="topbar-name" title={server ? name : file.path}>
        {name}
      </span>
      <span className="topbar-meta">
        {taken && <span className="topbar-date">{taken}</span>}
        <span className="topbar-count" aria-label={t("topbar.itemOf", { index: index + 1, count })}>
          {t("topbar.indexOf", { index: index + 1, count })}
        </span>
      </span>
    </div>
  );
}

export function TopBar({ file, index, count, infoOpen, fullscreen, favorite, slideshow, linked, liveText, actions, onPointerEnter, onPointerLeave }: Props) {
  const none = file === null;
  const video = file?.kind === "video";
  const noPicture = none || video;
  const server = isServerEntry(file);
  const noLocalPicture = noPicture || server;
  const t = useT();
  const trashable = useServerTrashable(server ? file : null);
  const slideshowLabel = slideshow ? t("lightbox.controls.stopslideshow") : t("lightbox.controls.slideshow");
  const slideshowIcon = slideshow ? IconPlayerStop : IconPlayerPlay;
  const liveTextLabel = liveText ? t("lightbox.controls.livetextoff") : t("lightbox.controls.livetext");
  const fullscreenLabel = fullscreen ? t("lightbox.controls.exitfullscreen") : t("lightbox.controls.fullscreen");
  const fullscreenIcon = fullscreen ? IconArrowsMinimize : IconArrowsMaximize;
  const serverMenu = useServerMenu(server ? file : linked, server, actions.notify, actions.openSource);
  const flagItems = localFlagItems(actions.localFlags, t);
  const trashed = actions.localFlags?.trashed === true;
  return (
    <header className="topbar" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <div className="topbar-start">
        <IconButton icon={IconArrowLeft} label={t("topmenu.library")} shortcut="L" onClick={actions.library} />
        <IconButton icon={IconPhotoPlus} label={t("keys.open")} shortcut={shortcut("O")} onClick={actions.open} />
        <div className="zoom-group needs-file opt-2" role="group" aria-label={t("topbar.zoom")}>
          <IconButton icon={IconZoomOut} label={t("lightbox.controls.zoomout")} shortcut="-" onClick={actions.zoomOut} disabled={noPicture} />
          <ZoomReadout onClick={actions.toggleActual} disabled={noPicture} />
          <IconButton icon={IconZoomIn} label={t("lightbox.controls.zoomin")} shortcut="+" onClick={actions.zoomIn} disabled={noPicture} />
        </div>
      </div>
      <Title file={file} index={index} count={count} />
      <div className="topbar-actions" role="toolbar" aria-label={t("topbar.viewerActions")}>
        {slideshow && <SlideshowControls slideshow={slideshow} actions={actions} />}
        <IconButton
          icon={favorite ? IconStarFilled : IconStar}
          label={favorite ? t("photopage.actions.unfavorite") : t("photopage.actions.favorite")}
          shortcut="F"
          onClick={actions.toggleFavorite}
          disabled={noPicture || favorite === null}
          className={favorite ? "needs-file favorite-on" : "needs-file"}
        />
        {liveText !== null && (
          <IconButton
            icon={IconTextRecognition}
            label={liveTextLabel}
            shortcut="T"
            onClick={actions.toggleLiveText}
            pressed={liveText}
            optional={1}
            className="needs-file"
          />
        )}
        <IconButton
          icon={IconPhotoEdit}
          label={t("editor.open")}
          shortcut="E"
          onClick={() => actions.edit?.()}
          disabled={none || !actions.edit}
          pressed={file?.edit ? true : undefined}
          className="needs-file"
        />
        <IconButton
          icon={IconRotateClockwise2}
          label={t("lightbox.toolbar.rotateCW")}
          shortcut="R"
          onClick={() => actions.rotate(true)}
          disabled={noLocalPicture}
          optional={1}
          className="needs-file"
        />
        <IconButton
          icon={slideshowIcon}
          label={slideshowLabel}
          shortcut="S"
          onClick={actions.slideshow}
          disabled={none}
          optional={1}
          className="needs-file"
        />
        <IconButton
          icon={fullscreenIcon}
          label={fullscreenLabel}
          shortcut="G"
          onClick={actions.toggleFullscreen}
          optional={2}
          className="needs-file"
        />
        <IconButton
          icon={infoOpen ? IconInfoCircleFilled : IconInfoCircle}
          label={infoOpen ? t("topbar.hideInfo") : t("keys.showInfo")}
          shortcut="I"
          onClick={actions.toggleInfo}
          disabled={none}
          pressed={infoOpen}
          tipEnd
          className="needs-file"
        />
        <IconButton
          icon={trashed ? IconArrowBackUp : IconTrash}
          label={trashed ? t("trash.restorePhoto") : server ? t("photopage.actions.trash") : t("keys.deletePhoto")}
          shortcut="D"
          onClick={actions.remove}
          disabled={none || (server && !trashable)}
          tipEnd
          className="needs-file"
        />
        <Menu
          label={t("moreactions")}
          icon={IconDotsVertical}
          groups={[
            [
              ...(liveText === null
                ? []
                : [{ icon: IconTextRecognition, label: liveTextLabel, shortcut: "T", onSelect: actions.toggleLiveText, className: "menu-narrow-1" }]),
              { icon: slideshowIcon, label: slideshowLabel, shortcut: "S", onSelect: actions.slideshow, disabled: none, className: "menu-narrow-1" },
              {
                icon: fullscreenIcon,
                label: fullscreenLabel,
                shortcut: "G",
                onSelect: actions.toggleFullscreen,
                className: "menu-narrow-2",
              },
              { icon: IconZoomIn, label: t("lightbox.controls.zoomin"), shortcut: "+", onSelect: actions.zoomIn, disabled: noPicture, className: "menu-narrow-2" },
              { icon: IconZoomOut, label: t("lightbox.controls.zoomout"), shortcut: "-", onSelect: actions.zoomOut, disabled: noPicture, className: "menu-narrow-2" },
              { icon: IconZoomReset, label: t("keys.fit"), shortcut: "0", onSelect: actions.fit, disabled: noPicture },
              { icon: IconRotate2, label: t("lightbox.toolbar.rotateCCW"), shortcut: `${t("keys.shift")}+R`, onSelect: () => actions.rotate(false), disabled: noLocalPicture },
              { icon: IconRotateClockwise2, label: t("lightbox.toolbar.rotateCW"), shortcut: "R", onSelect: () => actions.rotate(true), disabled: noLocalPicture, className: "menu-narrow-1" },
            ],
            [
              { icon: IconCopy, label: t("lightbox.controls.copy"), shortcut: shortcut("C"), onSelect: actions.copy, disabled: noLocalPicture },
              ...(actions.exportCopy ? [{ icon: IconFileExport, label: t("viewer.exportCopy"), onSelect: actions.exportCopy, testId: "viewer-export-copy" }] : []),
              { icon: IconFolderOpen, label: t("topbar.showInFolder"), onSelect: actions.reveal, disabled: none || server },
            ],
            ...(flagItems.length > 0 ? [flagItems] : []),
            ...(serverMenu.items.length > 0 ? [serverMenu.items] : []),
            [
              {
                icon: IconFolderPlus,
                label: t("topbar.addFolder"),
                onSelect: () => actions.addFolderToLibrary?.(),
                disabled: none || !actions.addFolderToLibrary,
              },
              {
                icon: IconLibraryPlus,
                label: t("modalalbum.title"),
                onSelect: () => actions.addToAlbum?.(),
                disabled: none || !actions.addToAlbum,
                testId: "viewer-add-to-album",
              },
              {
                icon: IconUpload,
                label: t("topbar.upload"),
                onSelect: () => actions.uploadToServer?.(),
                disabled: none || !actions.uploadToServer,
              },
              ...(server
                ? [{ icon: IconExternalLink, label: t("topbar.openInWeb"), onSelect: () => actions.openInWeb?.(), disabled: !actions.openInWeb }]
                : []),
            ],
            [
              ...(isMac ? [] : [{ icon: IconAppWindow, label: t("defaultViewer.set"), onSelect: actions.setDefaultViewer }]),
              { icon: IconEraser, label: t("topbar.clearCache"), onSelect: actions.clearCache },
              { icon: IconKeyboard, label: t("shortcuts.title"), shortcut: "?", onSelect: actions.shortcuts },
            ],
          ]}
        />
      </div>
      {serverMenu.dialogs}
    </header>
  );
}
