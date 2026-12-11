import {
  IconAppWindow,
  IconArrowLeft,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconCopy,
  IconDotsVertical,
  IconEraser,
  IconExternalLink,
  IconFolderOpen,
  IconFolderPlus,
  IconInfoCircle,
  IconInfoCircleFilled,
  IconKeyboard,
  IconPhotoPlus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconRotate2,
  IconRotateClockwise2,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconUpload,
  IconZoomIn,
  IconZoomOut,
  IconZoomReset,
} from "@tabler/icons-react";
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
import { Menu } from "../ui/Menu";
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
  reveal(): void;
  toggleInfo(): void;
  slideshow(): void;
  toggleFullscreen(): void;
  open(): void;
  setDefaultViewer(): void;
  clearCache(): void;
  library(): void;
  addFolderToLibrary?: () => void;
  uploadToServer?: () => void;
  openInWeb?: () => void;
  toggleFavorite(): void;
  shortcuts(): void;
  pauseSlideshow(): void;
  setSlideshowSeconds(seconds: number): void;
  notify: Notify;
  openSource(source: ViewerSource): void;
};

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
  actions: TopBarActions;
  onPointerEnter(): void;
  onPointerLeave(): void;
};

function ZoomReadout({ onClick, disabled }: { onClick(): void; disabled: boolean }) {
  const percent = useZoomPercent();
  return (
    <button
      type="button"
      className="zoom-readout"
      aria-label="Toggle fit and 100 %"
      data-tip="Fit / 100 %  Z"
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
  const progress = useSlideshowProgress();
  return (
    <div className="slideshow-controls" role="group" aria-label="Slideshow">
      <select
        className="slideshow-interval"
        aria-label="Time per photo in a slideshow"
        value={slideshow.seconds}
        onChange={e => {
          actions.setSlideshowSeconds(Number(e.target.value));
          e.target.blur();
        }}
      >
        {SLIDESHOW_SECONDS.map(s => (
          <option key={s} value={s}>
            {s}s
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
          label={slideshow.paused ? "Play slideshow" : "Pause slideshow"}
          shortcut="Space"
          onClick={actions.pauseSlideshow}
        />
      </div>
    </div>
  );
}

function Title({ file, index, count }: { file: FileEntry | null; index: number; count: number }) {
  const server = isServerEntry(file);
  const info = useImageInfo(server ? null : file);
  const remote = useServerPhoto(server ? file : null);
  if (!file) {
    return (
      <div className="topbar-title brand">
        <Logo size={24} />
        <span className="topbar-name">LibrePhotos</span>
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
        <span className="topbar-count" aria-label={`Item ${index + 1} of ${count}`}>
          {index + 1} of {count}
        </span>
      </span>
    </div>
  );
}

export function TopBar({ file, index, count, infoOpen, fullscreen, favorite, slideshow, linked, actions, onPointerEnter, onPointerLeave }: Props) {
  const none = file === null;
  const video = file?.kind === "video";
  const noPicture = none || video;
  const server = isServerEntry(file);
  const noLocalPicture = noPicture || server;
  const trashable = useServerTrashable(server ? file : null);
  const slideshowLabel = slideshow ? "Stop slideshow" : "Slideshow";
  const slideshowIcon = slideshow ? IconPlayerStop : IconPlayerPlay;
  const fullscreenLabel = fullscreen ? "Exit fullscreen" : "Fullscreen";
  const fullscreenIcon = fullscreen ? IconArrowsMinimize : IconArrowsMaximize;
  const serverMenu = useServerMenu(server ? file : linked, server, actions.notify, actions.openSource);
  return (
    <header className="topbar" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <div className="topbar-start">
        <IconButton icon={IconArrowLeft} label="Library" shortcut="L" onClick={actions.library} />
        <IconButton icon={IconPhotoPlus} label="Open" shortcut={shortcut("O")} onClick={actions.open} />
        <div className="zoom-group needs-file opt-2" role="group" aria-label="Zoom">
          <IconButton icon={IconZoomOut} label="Zoom out" shortcut="-" onClick={actions.zoomOut} disabled={noPicture} />
          <ZoomReadout onClick={actions.toggleActual} disabled={noPicture} />
          <IconButton icon={IconZoomIn} label="Zoom in" shortcut="+" onClick={actions.zoomIn} disabled={noPicture} />
        </div>
      </div>
      <Title file={file} index={index} count={count} />
      <div className="topbar-actions" role="toolbar" aria-label="Viewer actions">
        {slideshow && <SlideshowControls slideshow={slideshow} actions={actions} />}
        <IconButton
          icon={favorite ? IconStarFilled : IconStar}
          label={favorite ? "Remove from favorites" : "Add to favorites"}
          shortcut="F"
          onClick={actions.toggleFavorite}
          disabled={noPicture || favorite === null}
          className={favorite ? "needs-file favorite-on" : "needs-file"}
        />
        <IconButton
          icon={IconRotateClockwise2}
          label="Rotate 90° clockwise"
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
          label={infoOpen ? "Hide info panel" : "Show info panel"}
          shortcut="I"
          onClick={actions.toggleInfo}
          disabled={none}
          pressed={infoOpen}
          tipEnd
          className="needs-file"
        />
        <IconButton
          icon={IconTrash}
          label={server ? "Move to trash" : "Delete photo"}
          shortcut="D"
          onClick={actions.remove}
          disabled={none || (server && !trashable)}
          tipEnd
          className="needs-file"
        />
        <Menu
          label="More actions"
          icon={IconDotsVertical}
          groups={[
            [
              { icon: slideshowIcon, label: slideshowLabel, shortcut: "S", onSelect: actions.slideshow, disabled: none, className: "menu-narrow-1" },
              {
                icon: fullscreenIcon,
                label: fullscreenLabel,
                shortcut: "G",
                onSelect: actions.toggleFullscreen,
                className: "menu-narrow-2",
              },
              { icon: IconZoomIn, label: "Zoom in", shortcut: "+", onSelect: actions.zoomIn, disabled: noPicture, className: "menu-narrow-2" },
              { icon: IconZoomOut, label: "Zoom out", shortcut: "-", onSelect: actions.zoomOut, disabled: noPicture, className: "menu-narrow-2" },
              { icon: IconZoomReset, label: "Fit to window", shortcut: "0", onSelect: actions.fit, disabled: noPicture },
              { icon: IconRotate2, label: "Rotate 90° counter-clockwise", shortcut: "Shift+R", onSelect: () => actions.rotate(false), disabled: noLocalPicture },
              { icon: IconRotateClockwise2, label: "Rotate 90° clockwise", shortcut: "R", onSelect: () => actions.rotate(true), disabled: noLocalPicture, className: "menu-narrow-1" },
            ],
            [
              { icon: IconCopy, label: "Copy to clipboard", shortcut: shortcut("C"), onSelect: actions.copy, disabled: noLocalPicture },
              { icon: IconFolderOpen, label: "Show in folder", onSelect: actions.reveal, disabled: none || server },
            ],
            ...(serverMenu.items.length > 0 ? [serverMenu.items] : []),
            [
              {
                icon: IconFolderPlus,
                label: "Add this folder to library",
                onSelect: () => actions.addFolderToLibrary?.(),
                disabled: none || !actions.addFolderToLibrary,
              },
              {
                icon: IconUpload,
                label: "Upload to LibrePhotos",
                onSelect: () => actions.uploadToServer?.(),
                disabled: none || !actions.uploadToServer,
              },
              ...(server
                ? [{ icon: IconExternalLink, label: "Open in the web app", onSelect: () => actions.openInWeb?.(), disabled: !actions.openInWeb }]
                : []),
            ],
            [
              ...(isMac ? [] : [{ icon: IconAppWindow, label: "Set as default photo viewer", onSelect: actions.setDefaultViewer }]),
              { icon: IconEraser, label: "Clear thumbnail cache", onSelect: actions.clearCache },
              { icon: IconKeyboard, label: "Keyboard shortcuts", shortcut: "?", onSelect: actions.shortcuts },
            ],
          ]}
        />
      </div>
      {serverMenu.dialogs}
    </header>
  );
}
