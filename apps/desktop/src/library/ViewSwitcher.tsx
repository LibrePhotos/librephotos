import {
  IconCalendar,
  IconCalendarOff,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconSparkles,
  IconStar,
  IconVideo,
  type Icon,
} from "@tabler/icons-react";
import { EmptyState } from "../ui/Display";
import { Popover } from "../ui/Popover";
import { MENU_LABEL, SWITCHER_GROUPS, type PhotosPage } from "./photosViews";
import "./Memories.css";

const ICON: Record<PhotosPage, Icon> = {
  all: IconCalendar,
  undated: IconCalendar,
  recent: IconClock,
  memories: IconSparkles,
  favorites: IconStar,
  videos: IconVideo,
};

export function ViewSwitcher({ title, current, onChange }: { title: string; current: PhotosPage; onChange(page: PhotosPage): void }) {
  return (
    <Popover
      label="Photos views"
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
                    <span className="menu-label">{MENU_LABEL[page]}</span>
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

const EMPTY: Record<Exclude<PhotosPage, "all">, { icon: Icon; title: string; description: string }> = {
  favorites: {
    icon: IconStar,
    title: "No favourites yet",
    description: "Mark photos as favourites and they'll appear here.",
  },
  videos: {
    icon: IconVideo,
    title: "No videos yet",
    description: "Videos in the folders of your library appear here.",
  },
  recent: {
    icon: IconClock,
    title: "No recently added photos",
    description: "Pictures the library finds in your folders appear here, the newest first.",
  },
  undated: {
    icon: IconCalendarOff,
    title: "No photos without timestamps",
    description: "Photos without date information will appear here.",
  },
  memories: {
    icon: IconSparkles,
    title: "No memories yet",
    description:
      "Memories show photos taken around this date in earlier years. Your library has none from this month in past years, so check back next month or add a folder with older photos.",
  },
};

export function ViewEmptyState({ page }: { page: Exclude<PhotosPage, "all"> }) {
  const e = EMPTY[page];
  return <EmptyState icon={e.icon} title={e.title} description={e.description} testId={`empty-${page}`} />;
}
