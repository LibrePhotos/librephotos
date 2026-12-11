import { IconArrowsSort, IconCheck, IconChevronDown, IconFilter, IconX } from "@tabler/icons-react";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "../ui/Button";
import { TextInput, Select, type SelectOption } from "../ui/Inputs";
import { Popover } from "../ui/Popover";
import { SegmentedControl } from "../ui/Toggles";
import { libraryCameras } from "./api";
import {
  FILE_TYPE_LABEL,
  NO_SEARCH_FILTERS,
  SEARCH_FILE_TYPES,
  SEARCH_SORTS,
  SEARCH_SORT_LABEL,
  TAKEN_PRESETS,
  countSearchFilters,
  ratingLabel,
  searchChips,
  takenPreset,
  type SearchFileType,
  type SearchFilters,
  type SearchRating,
  type SearchSort,
} from "./searchModel";
import { serverCameraValues } from "./serverSearch";
import "./GridToolbar.css";
import "./Search.css";

const RATING_OPTIONS: SelectOption[] = [
  { value: "", label: "Any" },
  { value: "favorites", label: ratingLabel("favorites") },
  ...[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: ratingLabel(n) })),
];

function parseRating(value: string): SearchRating | undefined {
  if (value === "favorites") return "favorites";
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
}

type FileChoice = "all" | SearchFileType;

export function mergeCameras(local: readonly { value: string; count: number }[], server: readonly { value: string; count: number }[]): string[] {
  const byName = new Map<string, { value: string; count: number }>();
  for (const c of [...server, ...local]) {
    const key = c.value.toLowerCase();
    const seen = byName.get(key);
    if (seen) seen.count = Math.max(seen.count, c.count);
    else byName.set(key, { ...c });
  }
  return [...byName.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).map(c => c.value);
}

function useCameraNames(open: boolean, connected: boolean): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    Promise.all([libraryCameras().catch(() => []), connected ? serverCameraValues().catch(() => []) : Promise.resolve([])]).then(([local, server]) => {
      if (live) setNames(mergeCameras(local, server));
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [open, connected]);
  return names;
}

type UpdateFilters = Dispatch<SetStateAction<SearchFilters>>;

function FilterPanel({ filters, onChange, connected }: { filters: SearchFilters; onChange: UpdateFilters; connected: boolean }) {
  const cameras = useCameraNames(true, connected);
  const cameraOptions: SelectOption[] = [{ value: "", label: "Any camera" }, ...cameras.map(c => ({ value: c, label: c }))];
  if (filters.camera !== undefined && !cameras.some(c => c.toLowerCase() === filters.camera?.toLowerCase())) {
    cameraOptions.push({ value: filters.camera, label: filters.camera });
  }
  const set = (patch: Partial<SearchFilters>) => onChange(f => ({ ...f, ...patch }));
  const fileChoice: FileChoice = filters.fileType ?? "all";
  return (
    <div className="filter-panel search-filter-panel">
      <Select label="Camera" value={filters.camera ?? ""} options={cameraOptions} onChange={v => set({ camera: v === "" ? undefined : v })} data-testid="search-filter-camera" />
      <Select
        label="Rating"
        value={filters.rating === undefined ? "" : String(filters.rating)}
        options={RATING_OPTIONS}
        onChange={v => set({ rating: parseRating(v) })}
        data-testid="search-filter-rating"
      />
      <div className="filter-label">Taken</div>
      <div className="search-presets">
        {TAKEN_PRESETS.map(p => (
          <Button key={p.id} variant="default" size="compact" onClick={() => set(takenPreset(p.id, new Date()))}>
            {p.label}
          </Button>
        ))}
      </div>
      <div className="search-dates">
        <TextInput
          label="On or after"
          type="date"
          value={filters.takenAfter ?? ""}
          max={filters.takenBefore}
          onChange={e => set({ takenAfter: e.target.value || undefined })}
        />
        <TextInput
          label="On or before"
          type="date"
          value={filters.takenBefore ?? ""}
          min={filters.takenAfter}
          onChange={e => set({ takenBefore: e.target.value || undefined })}
        />
      </div>
      <div className="filter-label">File</div>
      <div className="filter-segmented">
        <SegmentedControl<FileChoice>
          label="File type"
          value={fileChoice}
          onChange={v => set({ fileType: v === "all" ? undefined : v })}
          data={[{ value: "all", label: "All" }, ...SEARCH_FILE_TYPES.map(t => ({ value: t, label: FILE_TYPE_LABEL[t] }))]}
        />
      </div>
    </div>
  );
}

export function SearchFilterButton({
  filters,
  onChange,
  connected,
}: {
  filters: SearchFilters;
  onChange: UpdateFilters;
  connected: boolean;
}) {
  const active = countSearchFilters(filters);
  const activeLabel = active > 0 ? `${active} ${active === 1 ? "filter" : "filters"} active` : null;
  return (
    <Popover
      label="Search filters"
      width={340}
      testId="search-filter-popover"
      trigger={({ open, toggle, ref }) => (
        <Button
          ref={ref}
          variant={active > 0 ? "light" : "neutral"}
          leftIcon={IconFilter}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={activeLabel ? `Filter, ${activeLabel}` : "Filter"}
          onClick={toggle}
          data-testid="search-filter-button"
        >
          Filter
          {active > 0 && <span className="toolbar-count">{active}</span>}
        </Button>
      )}
    >
      {() => <FilterPanel filters={filters} onChange={onChange} connected={connected} />}
    </Popover>
  );
}

export function SearchSortButton({ sort, onChange, ranked }: { sort: SearchSort; onChange(sort: SearchSort): void; ranked: boolean }) {
  const sorts = ranked ? SEARCH_SORTS : SEARCH_SORTS.filter(s => s !== "relevance");
  const shown = ranked || sort !== "relevance" ? sort : "newest";
  const name = `Sort: ${SEARCH_SORT_LABEL[shown]}`;
  return (
    <Popover
      label={name}
      role="menu"
      width={220}
      testId="search-sort-menu"
      trigger={({ open, toggle, ref }) => (
        <Button
          ref={ref}
          variant="neutral"
          leftIcon={IconArrowsSort}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={name}
          title={name}
          onClick={toggle}
          data-testid="search-sort-button"
        >
          {SEARCH_SORT_LABEL[shown]}
          <IconChevronDown size={14} stroke={1.75} className="toolbar-chevron" aria-hidden="true" />
        </Button>
      )}
    >
      {close => (
        <div className="menu-group" role="group">
          <div className="menu-heading">Sort by</div>
          {sorts.map(value => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === shown}
              className="menu-item"
              onClick={() => {
                close();
                onChange(value);
              }}
            >
              <span className="menu-label">{SEARCH_SORT_LABEL[value]}</span>
              {value === shown && <IconCheck size={16} stroke={1.75} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

export function OpenedChip({ label, onClose }: { label: string; onClose(): void }) {
  return (
    <div className="search-chips" role="group" aria-label="Opened from search" data-testid="search-opened">
      <span className="search-chip">
        <span>{label}</span>
        <button type="button" className="search-chip-remove" aria-label={`Close ${label}`} onClick={onClose}>
          <IconX size={14} stroke={2} />
        </button>
      </span>
    </div>
  );
}

export function SearchChips({ filters, onChange }: { filters: SearchFilters; onChange: UpdateFilters }) {
  const chips = searchChips(filters);
  if (chips.length === 0) return null;
  return (
    <div className="search-chips" role="group" aria-label="Search filters" data-testid="search-chips">
      {chips.map(chip => (
        <span key={chip.id} className="search-chip">
          {chip.face && <img className="search-chip-face" src={chip.face} alt="" draggable={false} />}
          <span>{chip.label}</span>
          <button type="button" className="search-chip-remove" aria-label={`Remove filter: ${chip.label}`} onClick={() => onChange(f => chip.remove(f))}>
            <IconX size={14} stroke={2} />
          </button>
        </span>
      ))}
      <Button variant="subtle" size="compact" onClick={() => onChange(NO_SEARCH_FILTERS)}>
        Clear all
      </Button>
    </div>
  );
}
