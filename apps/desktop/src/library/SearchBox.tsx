import {
  IconAlbum,
  IconCamera,
  IconMapPin,
  IconCompass,
  IconFolder,
  IconMap,
  IconPhoto,
  IconRefresh,
  IconSearch,
  IconTag,
  IconX,
  type Icon,
} from "@tabler/icons-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { t, useT } from "../i18n";
import { imageUrl } from "../ipc";
import { Loader } from "../ui/Button";
import { Avatar } from "../ui/Display";
import { modKey } from "../platform";
import { fileOf, remoteThumbUrl } from "./api";
import { flatSuggestions, type Suggestion } from "./searchSuggestions";
import { useSearchSuggestions } from "./useSearchSuggestions";
import "./Search.css";

const OPENED_ICON: Record<"place" | "thing" | "album", Icon> = { place: IconMap, thing: IconTag, album: IconAlbum };

function Glyph({ icon: I }: { icon: Icon }) {
  return (
    <span className="suggest-glyph" aria-hidden="true">
      <I size={18} stroke={1.5} />
    </span>
  );
}

function Picture({ src, round, fallback }: { src: string | null; round?: boolean; fallback: Icon }) {
  const [failed, setFailed] = useState(false);
  if (src === null || failed) return <Glyph icon={fallback} />;
  return <img className={`suggest-picture${round ? " round" : ""}`} src={src} alt="" onError={() => setFailed(true)} draggable={false} />;
}

function Lead({ item }: { item: Suggestion }) {
  switch (item.kind) {
    case "search":
      return <Glyph icon={IconSearch} />;
    case "explore":
      return <Glyph icon={IconCompass} />;
    case "example":
      return <Glyph icon={IconPhoto} />;
    case "person":
      return item.person.face ? (
        <Picture src={item.person.face} round fallback={IconPhoto} />
      ) : (
        <span className="suggest-glyph" aria-hidden="true">
          <Avatar name={item.person.name} size={24} />
        </span>
      );
    case "opened":
      return <Picture src={item.cover ? remoteThumbUrl(item.cover) : null} fallback={OPENED_ICON[item.opened.kind]} />;
    case "folder":
      return <Glyph icon={IconFolder} />;
    case "file":
      return <Picture src={imageUrl(fileOf(item.row), "thumb", 0, 0, "high")} fallback={IconPhoto} />;
    case "keyword":
      return <Glyph icon={IconTag} />;
    case "camera":
      return <Glyph icon={IconCamera} />;
    case "place":
      return <Glyph icon={IconMapPin} />;
    case "thing":
      return <Glyph icon={IconTag} />;
  }
}

function detailOf(item: Suggestion): string | null {
  switch (item.kind) {
    case "person":
      return t("count.faces", { count: item.count });
    case "opened":
    case "keyword":
    case "camera":
    case "place":
    case "thing":
      return t("count.photos", { count: item.count });
    case "folder":
      return item.detail;
    case "explore":
      return t("search.exploresubtitle");
    default:
      return null;
  }
}

export type SearchBoxProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQuery(query: string): void;
  placeholder: string;
  account: string | null;
  onPick(item: Suggestion): void;
};

export function SearchBox({ inputRef, query, onQuery, placeholder, account, onPick }: SearchBoxProps) {
  useT();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { groups, loading, failed, retry } = useSearchSuggestions(query, open, account);
  const items = useMemo(() => flatSuggestions(groups), [groups]);
  const indexOf = useMemo(() => new Map(items.map((item, i) => [item.id, i])), [items]);
  const shown = open && (items.length > 0 || failed);

  useEffect(() => setActive(0), [query, items.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  const pick = (item: Suggestion) => {
    setOpen(false);
    onPick(item);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!open) {
        setOpen(true);
        e.preventDefault();
        return;
      }
      if (items.length === 0) return;
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(i => (i + step + items.length) % items.length);
    } else if (e.key === "Enter") {
      const item = shown ? items[active] : undefined;
      if (item) {
        e.preventDefault();
        pick(item);
      } else setOpen(false);
    } else if (e.key === "Escape" && shown) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="lib-search-wrap" ref={rootRef}>
      <div className="lib-search">
        <IconSearch size={18} stroke={1.75} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && items[active] ? `${listId}-${active}` : undefined}
          value={query}
          onChange={e => {
            onQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={t("search.libraryLabel")}
          data-testid="library-search"
          spellCheck={false}
        />
        {open && loading && query.trim() !== "" && <Loader size={14} className="lib-search-loader" />}
        {query ? (
          <button
            type="button"
            className="lib-search-clear"
            aria-label={t("search.clear")}
            onClick={() => {
              onQuery("");
              inputRef.current?.focus();
            }}
          >
            <IconX size={16} stroke={1.75} />
          </button>
        ) : (
          <span className="lib-search-kbd" aria-hidden="true">
            <kbd className="kbd">{modKey()}</kbd>
            <kbd className="kbd">F</kbd>
          </span>
        )}
      </div>
      {shown && (
        <div className="suggest menu start lp-app-scheme" id={listId} role="listbox" aria-label={t("search.suggestions")} data-testid="search-suggestions">
          {groups.map(group => (
            <div key={group.id} role="group" aria-label={group.title || undefined}>
              {group.title && <div className="menu-heading">{group.title}</div>}
              {group.items.map(item => {
                const index = indexOf.get(item.id) ?? 0;
                const detail = detailOf(item);
                return (
                  <div
                    key={item.id}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    className={`menu-item suggest-item${index === active ? " active" : ""}`}
                    onPointerMove={() => setActive(index)}
                    onPointerDown={e => e.preventDefault()}
                    onClick={() => pick(item)}
                  >
                    <Lead item={item} />
                    <span className="suggest-text">
                      <span className="suggest-label">{item.label}</span>
                      {detail && <span className="suggest-detail">{detail}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          {failed && (
            <button type="button" className="menu-item" onClick={retry}>
              <IconRefresh size={18} stroke={1.5} aria-hidden="true" />
              <span className="menu-label">{t("search.suggestionsFailed")}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
