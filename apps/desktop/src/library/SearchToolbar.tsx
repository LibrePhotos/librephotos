import { IconArrowsSort, IconCheck, IconChevronDown, IconFilter, IconX } from "@tabler/icons-react";
import { type Dispatch, type SetStateAction } from "react";
import { Button } from "../ui/Button";
import { Popover } from "../ui/Popover";
import { FilterPanel } from "./SearchFilterPanel";
import { NO_SEARCH_FILTERS, SEARCH_SORTS, SEARCH_SORT_LABEL, countSearchFilters, searchChips, type SearchFilters, type SearchSort } from "./searchModel";
import "./GridToolbar.css";
import "./Search.css";

type UpdateFilters = Dispatch<SetStateAction<SearchFilters>>;

export function SearchFilterButton({
  filters,
  onChange,
  connected,
  account,
}: {
  filters: SearchFilters;
  onChange: UpdateFilters;
  connected: boolean;
  account: string | null;
}) {
  const active = countSearchFilters(filters);
  const activeLabel = active > 0 ? `${active} ${active === 1 ? "filter" : "filters"} active` : null;
  return (
    <Popover
      label="Search filters"
      width={440}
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
      {() => <FilterPanel filters={filters} onChange={onChange} connected={connected} account={account} />}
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
