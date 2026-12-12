import { IconMapPin, IconTag, IconUser } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { useT } from "../i18n";
import { searchMatches, type SearchMatches } from "./searchSuggestions";
import type { OpenedResult } from "./searchSuggestions";
import type { SearchPerson } from "./searchModel";
import { serverImage } from "./serverSearch";
import { useServerLists } from "./useSearchSuggestions";

function Face({ person }: { person: SearchPerson }) {
  const [failed, setFailed] = useState(false);
  if (person.face === null || failed) {
    return (
      <span className="search-match-face search-match-face-empty" aria-hidden="true">
        <IconUser size={14} stroke={1.75} />
      </span>
    );
  }
  return <img className="search-match-face" src={person.face} alt="" onError={() => setFailed(true)} draggable={false} />;
}

const NO_MATCHES: SearchMatches = { people: [], places: [], things: [] };

export function SearchMatchChips({
  words,
  account,
  onPerson,
  onOpenResult,
}: {
  words: string;
  account: string | null;
  onPerson(person: SearchPerson): void;
  onOpenResult(opened: OpenedResult): void;
}) {
  const t = useT();
  const wanted = account !== null && words.trim() !== "";
  const { loaded } = useServerLists(account, wanted);
  const matches = useMemo(() => (loaded && wanted ? searchMatches(words, loaded.lists, serverImage) : NO_MATCHES), [loaded, wanted, words]);
  if (matches.people.length + matches.places.length + matches.things.length === 0) return null;
  return (
    <div className="search-matches" role="group" aria-label={t("matchChips.label")} data-testid="search-matches">
      {matches.people.map(person => (
        <button key={`person-${person.id}`} type="button" className="search-match" onClick={() => onPerson(person)}>
          <Face person={person} />
          {person.name}
        </button>
      ))}
      {matches.places.map(place => (
        <button key={`place-${place.id}`} type="button" className="search-match" data-icon="" onClick={() => onOpenResult(place)}>
          <IconMapPin size={16} stroke={1.75} aria-hidden="true" className="search-match-icon" />
          {place.title}
        </button>
      ))}
      {matches.things.map(thing => (
        <button key={`thing-${thing.id}`} type="button" className="search-match" data-icon="" onClick={() => onOpenResult(thing)}>
          <IconTag size={16} stroke={1.75} aria-hidden="true" className="search-match-icon" />
          {thing.title}
        </button>
      ))}
    </div>
  );
}
