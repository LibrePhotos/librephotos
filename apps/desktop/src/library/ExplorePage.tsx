import { IconCompass, IconMap2, IconTag, type Icon } from "@tabler/icons-react";
import { useState } from "react";
import { Loader } from "../ui/Button";
import { Avatar, EmptyState } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import { remoteThumbUrl } from "./api";
import type { SearchPerson } from "./searchModel";
import { displayLabel, explorePeople, explorePlaces, exploreThings, personOf } from "./searchSuggestions";
import type { Collection } from "./searchSuggestions";
import { serverImage } from "./serverSearch";
import { useServerLists } from "./useSearchSuggestions";
import "./Search.css";

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Cover({ hash, placeholder: P }: { hash: string | null; placeholder: Icon }) {
  const [failed, setFailed] = useState(false);
  if (hash === null || failed) {
    return (
      <span className="explore-cover explore-cover-empty" aria-hidden="true">
        <P size={32} stroke={1.5} />
      </span>
    );
  }
  return <img className="explore-cover" src={remoteThumbUrl(hash, "big")} alt="" onError={() => setFailed(true)} draggable={false} />;
}

function Face({ person }: { person: SearchPerson }) {
  const [failed, setFailed] = useState(false);
  if (person.face === null || failed) {
    return (
      <span className="explore-face explore-face-empty">
        <Avatar name={person.name} size={72} />
      </span>
    );
  }
  return <img className="explore-face" src={person.face} alt="" onError={() => setFailed(true)} draggable={false} />;
}

type Tile = { key: string; title: string; photos: number; cover: string | null; collection: Collection };

function Tiles({ title, summary, tiles, placeholder, onOpen }: { title: string; summary: string; tiles: Tile[]; placeholder: Icon; onOpen(c: Collection): void }) {
  if (tiles.length === 0) return null;
  return (
    <section className="explore-section">
      <div className="explore-heading">
        <h2>{title}</h2>
        <span>{summary}</span>
      </div>
      <div className="explore-tiles">
        {tiles.map(t => (
          <button key={t.key} type="button" className="explore-tile" onClick={() => onOpen(t.collection)}>
            <Cover hash={t.cover} placeholder={placeholder} />
            <span className="explore-tile-title">{t.title}</span>
            <span className="explore-tile-meta">{count(t.photos, "photo", "photos")}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function ExplorePage({ account, onPerson, onCollection }: { account: string | null; onPerson(p: SearchPerson): void; onCollection(c: Collection): void }) {
  const { loaded } = useServerLists(account, true);
  const header = <PageHeader title="Explore" subtitle="People, places and things in your library" loading={account !== null && loaded === null} testId="library-title" />;
  if (account === null) {
    return (
      <>
        {header}
        <EmptyState icon={IconCompass} title="Connect to LibrePhotos to explore" description="Explore shows the people, places and things your LibrePhotos server found in your photos." />
      </>
    );
  }
  if (loaded === null) {
    return (
      <>
        {header}
        <div className="page-loading">
          <Loader size={28} label="Loading people, places and things" />
        </div>
      </>
    );
  }
  const { lists } = loaded;
  const people = explorePeople(lists.people).map(p => personOf(p, serverImage));
  const places: Tile[] = explorePlaces(lists.places).map(p => ({
    key: `place-${p.id}`,
    title: p.title,
    photos: p.photo_count,
    cover: p.cover_photos[0]?.image_hash ?? null,
    collection: { kind: "place", id: p.id, title: p.title },
  }));
  const things: Tile[] = exploreThings(lists.things).map(t => ({
    key: `thing-${t.id}`,
    title: displayLabel(t.title),
    photos: t.photo_count,
    cover: t.cover_photos[0]?.image_hash ?? null,
    collection: { kind: "thing", id: t.id, title: displayLabel(t.title) },
  }));
  const empty = people.length === 0 && places.length === 0 && things.length === 0;
  return (
    <>
      {header}
      {empty ? (
        <EmptyState icon={IconCompass} title="Nothing to explore yet" description="Once LibrePhotos has found people, places and things in your photos, they show up here." />
      ) : (
        <div className="explore" data-testid="explore-page">
          {people.length > 0 && (
            <section className="explore-section">
              <div className="explore-heading">
                <h2>People</h2>
                <span>{count(lists.people.length, "person", "people")}</span>
              </div>
              <div className="explore-people">
                {people.map(p => (
                  <button key={p.id} type="button" className="explore-person" onClick={() => onPerson(p)}>
                    <Face person={p} />
                    <span className="explore-tile-title">{p.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <Tiles title="Places" summary={count(lists.places.length, "place", "places")} tiles={places} placeholder={IconMap2} onOpen={onCollection} />
          <Tiles title="Things" summary={count(lists.things.length, "thing", "things")} tiles={things} placeholder={IconTag} onOpen={onCollection} />
        </div>
      )}
    </>
  );
}
