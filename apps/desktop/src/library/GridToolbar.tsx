import { IconAdjustmentsHorizontal, IconArrowsSort, IconCamera, IconCheck, IconChevronDown, IconFilter, IconStar } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Popover } from "../ui/Popover";
import { SegmentedControl, Switch } from "../ui/Toggles";
import {
  LIBRARY_ORDERS,
  MAX_PHOTO_SIZE,
  MIN_PHOTO_SIZE,
  ORDER_LABEL,
  PHOTO_SIZE_STEP,
  clampPhotoSize,
  countActiveFilters,
  describeFilter,
  sameFilter,
  type LibraryFilter,
  type LibraryMedia,
  type LibraryOrder,
} from "./viewOptions";
import "./GridToolbar.css";

export function FilterButton({
  current,
  saved,
  onChange,
  onReset,
  onSaveDefault,
  saving,
}: {
  current: LibraryFilter;
  saved: LibraryFilter;
  onChange(filter: LibraryFilter): void;
  onReset(): void;
  onSaveDefault(): void;
  saving: boolean;
}) {
  const active = countActiveFilters(current);
  const isDefault = sameFilter(current, saved);
  const set = (patch: Partial<LibraryFilter>) => onChange({ ...current, ...patch });
  const activeLabel = active > 0 ? `${active} ${active === 1 ? "filter" : "filters"} active` : null;
  return (
    <Popover
      label="Filter timeline"
      testId="filter-popover"
      trigger={({ open, toggle, ref }) => (
        <Button
          ref={ref}
          variant={active > 0 ? "light" : "neutral"}
          leftIcon={IconFilter}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={activeLabel ? `Filter, ${activeLabel}` : "Filter"}
          onClick={toggle}
          data-testid="filter-button"
        >
          Filter
          {active > 0 && <span className="toolbar-count">{active}</span>}
        </Button>
      )}
    >
      {() => (
        <div className="filter-panel">
          <div className="filter-label">Media type</div>
          <div className="filter-segmented">
            <SegmentedControl<LibraryMedia>
              label="Media type"
              value={current.media}
              onChange={media => set({ media })}
              data={[
                { value: "all", label: "All" },
                { value: "photos", label: "Photos" },
                { value: "videos", label: "Videos" },
              ]}
            />
          </div>
          <div className="filter-label">Show only</div>
          <Switch
            checked={current.favorites}
            onChange={favorites => set({ favorites })}
            disabled={saving}
            testId="filter-favorites"
            label={
              <span className="filter-option">
                <IconStar size={16} stroke={1.75} className="filter-star" aria-hidden="true" />
                Favourites
              </span>
            }
          />
          <Switch
            checked={current.raw}
            onChange={raw => set({ raw })}
            disabled={saving}
            label={
              <span className="filter-option">
                <IconCamera size={16} stroke={1.75} aria-hidden="true" />
                RAW files
              </span>
            }
          />
          <div className="menu-sep" role="separator" />
          {isDefault ? (
            <div className="filter-default">
              <IconCheck size={16} stroke={1.75} aria-hidden="true" />
              This is your default view
            </div>
          ) : (
            <>
              <div className="filter-default">Your default: {describeFilter(saved)}</div>
              <div className="filter-actions">
                <Button variant="subtle" size="compact" onClick={onReset} disabled={saving}>
                  Reset to default
                </Button>
                <Button variant="filled" size="compact" onClick={onSaveDefault} loading={saving}>
                  Save as default
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Popover>
  );
}

export function SortButton({ order, onChange }: { order: LibraryOrder; onChange(order: LibraryOrder): void }) {
  const name = `Sort: ${ORDER_LABEL[order]}`;
  return (
    <Popover
      label={name}
      role="menu"
      width={240}
      testId="sort-menu"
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
          data-testid="sort-button"
        >
          {ORDER_LABEL[order]}
          <IconChevronDown size={14} stroke={1.75} className="toolbar-chevron" aria-hidden="true" />
        </Button>
      )}
    >
      {close => (
        <div className="menu-group" role="group">
          <div className="menu-heading">Sort by</div>
          {LIBRARY_ORDERS.map(value => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === order}
              className="menu-item"
              onClick={() => {
                close();
                onChange(value);
              }}
            >
              <span className="menu-label">{ORDER_LABEL[value]}</span>
              {value === order && <IconCheck size={16} stroke={1.75} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

function PhotoSizeSlider({ value, onChange }: { value: number; onChange(value: number): void }) {
  const change = (next: number) => onChange(clampPhotoSize(next));
  const pct = ((value - MIN_PHOTO_SIZE) / (MAX_PHOTO_SIZE - MIN_PHOTO_SIZE)) * 100;
  return (
    <div className="size-field">
      <input
        type="range"
        className="size-slider"
        min={MIN_PHOTO_SIZE}
        max={MAX_PHOTO_SIZE}
        step={PHOTO_SIZE_STEP}
        value={value}
        aria-label="Photo size"
        style={{ "--size-fill": `${pct}%` } as CSSProperties}
        onChange={e => change(Number(e.target.value))}
        data-testid="photo-size"
      />
      <div className="size-marks" aria-hidden="true">
        {[0.5, 1, 2].map(m => (
          <span key={m} style={{ left: `${((m - MIN_PHOTO_SIZE) / (MAX_PHOTO_SIZE - MIN_PHOTO_SIZE)) * 100}%` }}>
            {m}
          </span>
        ))}
      </div>
      <div className="size-hint">Lower = bigger thumbnails</div>
      <div className="size-current">Current: {value.toFixed(2)}</div>
    </div>
  );
}

export function ViewOptionsButton({ photoSize, onPhotoSize }: { photoSize: number; onPhotoSize(value: number): void }) {
  return (
    <Popover
      label="Photo display settings"
      width={260}
      testId="view-options"
      trigger={({ open, toggle, ref }) => (
        <IconButton ref={ref} icon={IconAdjustmentsHorizontal} label="View options" pressed={open} noTip={open} tipEnd onClick={toggle} />
      )}
    >
      {() => (
        <div className="filter-panel">
          <div className="filter-label">Photo size</div>
          <PhotoSizeSlider value={photoSize} onChange={onPhotoSize} />
        </div>
      )}
    </Popover>
  );
}
