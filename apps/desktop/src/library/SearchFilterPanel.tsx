import type { MetadataValueField } from "@librephotos/api-client/core";
import type { ParseKeys } from "i18next";
import { useEffect, useId, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { Select, TextInput, type SelectOption } from "../ui/Inputs";
import { SegmentedControl } from "../ui/Toggles";
import { libraryMetadataValues } from "./api";
import {
  FILE_TYPE_LABEL,
  NO_SEARCH_FILTERS,
  SEARCH_FILE_TYPES,
  TAKEN_PRESETS,
  addPerson,
  countSearchFilters,
  ratingLabel,
  takenPreset,
  type SearchFileType,
  type SearchFilters,
  type SearchRating,
} from "./searchModel";
import { ExtensionFilter } from "./ExtensionFilter";
import { RangeFilter } from "./RangeFilter";
import { RANGE_FIELDS } from "./searchRanges";
import { personOf } from "./searchSuggestions";
import { serverImage, serverMetadataValues } from "./serverSearch";
import { useServerLists } from "./useSearchSuggestions";

type UpdateFilters = Dispatch<SetStateAction<SearchFilters>>;
type Count = { value: string; count: number };

const ratingOptions = (any: string): SelectOption[] => [
  { value: "", label: any },
  { value: "favorites", label: ratingLabel("favorites") },
  ...[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: ratingLabel(n) })),
];

function parseRating(value: string): SearchRating | undefined {
  if (value === "favorites") return "favorites";
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
}

const VALUE_FIELDS: readonly { field: MetadataValueField; label: ParseKeys; placeholder: ParseKeys }[] = [
  { field: "make", label: "searchfilter.make.label", placeholder: "searchfilter.make.placeholder" },
  { field: "camera", label: "searchfilter.camera.label", placeholder: "searchfilter.camera.placeholder" },
  { field: "lens", label: "searchfilter.lens.label", placeholder: "searchfilter.lens.placeholder" },
];

const UNKNOWN_PERSON_MARKER = "Unknown - Other";

export function mergeValues(local: readonly Count[], server: readonly Count[]): string[] {
  const byName = new Map<string, Count>();
  for (const c of [...server, ...local]) {
    const key = c.value.toLowerCase();
    const seen = byName.get(key);
    if (seen) seen.count = Math.max(seen.count, c.count);
    else byName.set(key, { ...c });
  }
  return [...byName.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).map(c => c.value);
}

function useMetadataNames(field: MetadataValueField, connected: boolean): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all([libraryMetadataValues(field).catch(() => []), connected ? serverMetadataValues(field).catch(() => []) : Promise.resolve([])]).then(
      ([local, server]) => {
        if (live) setNames(mergeValues(local, server));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [field, connected]);
  return names;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="search-filter-section" role="group" aria-labelledby={id}>
      <h3 id={id} className="search-filter-heading">
        {title}
      </h3>
      {children}
    </section>
  );
}

function MetadataValueSelect({ field, label, placeholder, value, onChange, connected }: { field: MetadataValueField; label: string; placeholder: string; value: string | undefined; onChange(value: string | undefined): void; connected: boolean }) {
  const names = useMetadataNames(field, connected);
  const options: SelectOption[] = [{ value: "", label: placeholder }, ...names.map(n => ({ value: n, label: n }))];
  if (value !== undefined && !names.some(n => n.toLowerCase() === value.toLowerCase())) options.push({ value, label: value });
  return <Select label={label} value={value ?? ""} options={options} onChange={v => onChange(v === "" ? undefined : v)} data-testid={`search-filter-${field}`} />;
}

function PeopleFilter({ filters, onChange, account }: { filters: SearchFilters; onChange: UpdateFilters; account: string }) {
  const t = useT();
  const { loaded } = useServerLists(account, true);
  const chosen = new Set((filters.people ?? []).map(p => p.id));
  const people = (loaded?.lists.people ?? []).filter(p => p.name !== UNKNOWN_PERSON_MARKER && p.face_count > 0 && !chosen.has(p.id));
  const options: SelectOption[] = [{ value: "", label: t("searchfilter.people.placeholder") }, ...people.map(p => ({ value: String(p.id), label: p.name }))];
  return (
    <div className="search-hidden-label">
      <Select
        label={t("searchfilter.people.placeholder")}
        description={t("searchfilter.people.hint")}
        value=""
        options={options}
        onChange={v => {
          const person = people.find(p => String(p.id) === v);
          if (person) onChange(f => addPerson({ ...f, folder: undefined }, personOf(person, serverImage)));
        }}
        data-testid="search-filter-person"
      />
    </div>
  );
}

type FileChoice = "all" | SearchFileType;
type LocationChoice = "any" | "with" | "without";

export function FilterPanel({ filters, onChange, connected, account }: { filters: SearchFilters; onChange: UpdateFilters; connected: boolean; account: string | null }) {
  const t = useT();
  const set = (patch: Partial<SearchFilters>) => onChange(f => ({ ...f, ...patch }));
  const fileChoice: FileChoice = filters.fileType ?? "all";
  const location: LocationChoice = filters.hasLocation === undefined ? "any" : filters.hasLocation ? "with" : "without";
  return (
    <div className="filter-panel search-filter-panel">
      {connected && account !== null && (
        <Section title={t("searchfilter.section.people")}>
          <PeopleFilter filters={filters} onChange={onChange} account={account} />
        </Section>
      )}
      <Section title={t("searchfilter.section.camera")}>
        {VALUE_FIELDS.map(v => (
          <MetadataValueSelect
            key={v.field}
            field={v.field}
            label={t(v.label)}
            placeholder={t(v.placeholder)}
            value={filters[v.field]}
            onChange={value => set({ [v.field]: value })}
            connected={connected}
          />
        ))}
      </Section>
      <Section title={t("searchfilter.section.exposure")}>
        {RANGE_FIELDS.map(field => {
          const range = filters[field.id];
          return <RangeFilter key={field.id} field={field} range={range} onChange={next => set({ [field.id]: next })} />;
        })}
      </Section>
      <Section title={t("searchfilter.section.rating")}>
        <div className="search-hidden-label">
          <Select
            label={t("searchfilter.section.rating")}
            value={filters.rating === undefined ? "" : String(filters.rating)}
            options={ratingOptions(t("searchfilter.rating.any"))}
            onChange={v => set({ rating: parseRating(v) })}
            data-testid="search-filter-rating"
          />
        </div>
      </Section>
      <Section title={t("searchfilter.section.taken")}>
        <div className="search-presets">
          {TAKEN_PRESETS.map(p => (
            <Button key={p.id} variant="default" size="compact" onClick={() => set(takenPreset(p.id, new Date()))}>
              {t(p.label)}
            </Button>
          ))}
        </div>
        <div className="search-dates">
          <TextInput
            label={t("searchfilter.taken.after")}
            type="date"
            value={filters.takenAfter ?? ""}
            max={filters.takenBefore}
            onChange={e => set({ takenAfter: e.target.value || undefined })}
          />
          <TextInput
            label={t("searchfilter.taken.before")}
            type="date"
            value={filters.takenBefore ?? ""}
            min={filters.takenAfter}
            onChange={e => set({ takenBefore: e.target.value || undefined })}
          />
        </div>
      </Section>
      <Section title={t("searchfilter.section.location")}>
        <div className="filter-segmented">
          <SegmentedControl<LocationChoice>
            label={t("searchfilter.section.location")}
            value={location}
            onChange={v => set({ hasLocation: v === "any" ? undefined : v === "with" })}
            data={[
              { value: "any", label: t("searchfilter.location.any") },
              { value: "with", label: t("searchfilter.location.with") },
              { value: "without", label: t("searchfilter.location.without") },
            ]}
          />
        </div>
      </Section>
      <Section title={t("searchfilter.section.file")}>
        <div className="filter-segmented">
          <SegmentedControl<FileChoice>
            label={t("searchFilters.fileType")}
            value={fileChoice}
            onChange={v => set({ fileType: v === "all" ? undefined : v })}
            data={[{ value: "all", label: t("gridToolbar.all") }, ...SEARCH_FILE_TYPES.map(type => ({ value: type, label: t(FILE_TYPE_LABEL[type]) }))]}
          />
        </div>
        <ExtensionFilter value={filters.extension} onChange={extension => set({ extension })} />
      </Section>
      {countSearchFilters(filters) > 0 && (
        <div className="filter-actions search-filter-clear">
          <Button variant="subtle" size="compact" onClick={() => onChange(NO_SEARCH_FILTERS)}>
            {t("searchfilter.clearall")}
          </Button>
        </div>
      )}
    </div>
  );
}
