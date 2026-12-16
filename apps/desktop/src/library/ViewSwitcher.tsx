import {
  IconArchive,
  IconCalendar,
  IconCalendarOff,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconEyeOff,
  IconFileText,
  IconMapPinOff,
  IconScreenshot,
  IconSparkles,
  IconStar,
  IconTrash,
  IconVideo,
  type Icon,
} from "@tabler/icons-react";
import { LOCAL_TRASH_DAYS } from "@librephotos/local-db";
import { useT } from "../i18n";
import { TRASH_KEY } from "../platform";
import { EmptyState } from "../ui/Display";
import { Popover } from "../ui/Popover";
import { MENU_LABEL, SWITCHER_GROUPS, type PhotosPage } from "./photosViews";
import "./Memories.css";

const ICON: Record<PhotosPage, Icon> = {
  all: IconCalendar,
  undated: IconCalendar,
  nolocation: IconMapPinOff,
  recent: IconClock,
  memories: IconSparkles,
  favorites: IconStar,
  videos: IconVideo,
  hidden: IconEyeOff,
  archived: IconArchive,
  screenshots: IconScreenshot,
  documents: IconFileText,
  trash: IconTrash,
};

export function ViewSwitcher({ title, current, onChange }: { title: string; current: PhotosPage; onChange(page: PhotosPage): void }) {
  const t = useT();
  return (
    <Popover
      label={t("views.menu")}
      role="menu"
      width={240}
      align="start"
      testId="view-switcher-menu"
      trigger={({ open, toggle, ref }) => (
        <button
          ref={ref}
          type="button"
          className="view-switcher"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={toggle}
          data-testid="view-switcher"
        >
          {title}
          <IconChevronDown size={20} stroke={1.75} className="view-switcher-chevron" aria-hidden="true" />
        </button>
      )}
    >
      {close => (
        <>
          {SWITCHER_GROUPS.map((group, g) => (
            <div key={g} className="menu-group" role="group">
              {g > 0 && <div className="menu-sep" role="separator" />}
              {group.map(page => {
                const I = ICON[page];
                return (
                  <button
                    key={page}
                    type="button"
                    role="menuitemradio"
                    aria-checked={page === current}
                    className="menu-item"
                    data-testid={`view-${page}`}
                    onClick={() => {
                      close();
                      onChange(page);
                    }}
                  >
                    <I size={18} stroke={1.75} aria-hidden="true" />
                    <span className="menu-label">{t(MENU_LABEL[page])}</span>
                    {page === current && <IconCheck size={16} stroke={1.75} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}
        </>
      )}
    </Popover>
  );
}

const EMPTY = {
  favorites: { icon: IconStar, title: "views.empty.favouritesTitle", description: "views.empty.favourites" },
  videos: { icon: IconVideo, title: "emptystate.videos.title", description: "views.empty.videos" },
  recent: { icon: IconClock, title: "emptystate.recent.title", description: "views.empty.recent" },
  undated: { icon: IconCalendarOff, title: "emptystate.notimestamp.title", description: "emptystate.notimestamp.description" },
  nolocation: { icon: IconMapPinOff, title: "emptystate.nolocation.title", description: "emptystate.nolocation.description" },
  memories: { icon: IconSparkles, title: "memories.emptytitle", description: "views.empty.memories" },
  hidden: { icon: IconEyeOff, title: "emptystate.hidden.title", description: "emptystate.hidden.description" },
  archived: { icon: IconArchive, title: "emptystate.archived.title", description: "emptystate.archived.description" },
  screenshots: { icon: IconScreenshot, title: "emptystate.screenshots.title", description: "views.empty.screenshots" },
  documents: { icon: IconFileText, title: "emptystate.documents.title", description: "views.empty.documents" },
  trash: { icon: IconTrash, title: "emptystate.deleted.title", description: "views.empty.trash" },
} as const satisfies Record<Exclude<PhotosPage, "all">, { icon: Icon; title: string; description: string }>;

export function ViewEmptyState({ page }: { page: Exclude<PhotosPage, "all"> }) {
  const t = useT();
  const e = EMPTY[page];
  const description = t(e.description, { count: LOCAL_TRASH_DAYS, trash: t(TRASH_KEY) });
  return <EmptyState icon={e.icon} title={t(e.title)} description={description} testId={`empty-${page}`} />;
}
