import type { LocalPlaceFilter } from "@librephotos/local-db";
import { IconArrowLeft, IconCompass, IconMap2, IconTag, type Icon } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { t, useT } from "../i18n";
import { Loader } from "../ui/Button";
import { Avatar, EmptyState } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import { imageUrl } from "../ipc";
import { Button } from "../ui/Button";
import { remoteThumbUrl, type LibraryFile, type PlaceCountry } from "./api";
import { useLocalThings } from "../smart/LocalSmartSections";
import { useLibraryPlaces } from "./hooks";
import type { SearchPerson } from "./searchModel";
import { displayLabel, exploreSections, type ExploreTile, type OpenedResult } from "./searchSuggestions";
import { serverImage } from "./serverSearch";
import { useServerLists } from "./useSearchSuggestions";
import { townTitles } from "./townTitles";
import "./Search.css";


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

function Tiles({ title, summary, tiles, placeholder, onOpen }: { title: string; summary: string; tiles: ExploreTile[]; placeholder: Icon; onOpen(c: OpenedResult): void }) {
  if (tiles.length === 0) return null;
  return (
    <section className="explore-section">
      <div className="explore-heading">
        <h2>{title}</h2>
        <span>{summary}</span>
      </div>
      <div className="explore-tiles">
        {tiles.map(tile => (
          <button key={tile.key} type="button" className="explore-tile" onClick={() => onOpen(tile.opened)}>
            <Cover hash={tile.cover} placeholder={placeholder} />
            <span className="explore-tile-title">{tile.title}</span>
            <span className="explore-tile-meta">{t("count.photos", { count: tile.photos })}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

type PlaceTile = { key: string; title: string; count: number; cover: LibraryFile; open(): void };

function LocalCover({ file, placeholder: P = IconMap2 }: { file: LibraryFile; placeholder?: Icon }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="explore-cover explore-cover-empty" aria-hidden="true">
        <P size={32} stroke={1.5} />
      </span>
    );
  }
  return <img className="explore-cover" src={imageUrl(file, "thumb", 0, 0, "low")} alt="" onError={() => setFailed(true)} draggable={false} />;
}

function PlaceTiles({
  title,
  summary,
  tiles,
  back,
  placeholder,
  testId = "explore-local-places",
}: {
  title: string;
  summary: string;
  tiles: PlaceTile[];
  back: { label: string; onClick(): void; all: () => void } | null;
  placeholder?: Icon;
  testId?: string;
}) {
  return (
    <section className="explore-section" data-testid={testId}>
      <div className="explore-heading">
        {back && (
          <Button variant="subtle" size="xs" leftIcon={IconArrowLeft} onClick={back.onClick}>
            {back.label}
          </Button>
        )}
        <h2>{title}</h2>
        <span>{summary}</span>
        {back && (
          <Button variant="subtle" size="xs" onClick={back.all}>
            {t("explore.allPhotos")}
          </Button>
        )}
      </div>
      <div className="explore-tiles">
        {tiles.map(tile => (
          <button key={tile.key} type="button" className="explore-tile" onClick={tile.open}>
            <LocalCover file={tile.cover} placeholder={placeholder} />
            <span className="explore-tile-title">{tile.title}</span>
            <span className="explore-tile-meta">{t("count.photos", { count: tile.count })}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function LocalPlaces({ countries, onPlace }: { countries: PlaceCountry[]; onPlace(place: LocalPlaceFilter): void }) {
  const [opened, setOpened] = useState<string | null>(null);
  const country = countries.find(c => c.country === opened) ?? null;
  if (country === null) {
    const tiles = countries.map(c => ({ key: c.country, title: c.country, count: c.count, cover: c.cover, open: () => setOpened(c.country) }));
    return <PlaceTiles title={t("sidemenu.places")} summary={t("explore.countryCount", { count: countries.length })} tiles={tiles} back={null} />;
  }
  const titles = townTitles(country.towns);
  const tiles = country.towns.map((p, i) => ({
    key: `${p.region}|${p.town}`,
    title: titles[i] ?? p.town,
    count: p.count,
    cover: p.cover,
    open: () => onPlace({ country: p.country, region: p.region, town: p.town }),
  }));
  return (
    <PlaceTiles
      title={country.country}
      summary={t("explore.townCount", { count: country.towns.length })}
      tiles={tiles}
      back={{ label: t("sidemenu.places"), onClick: () => setOpened(null), all: () => onPlace({ country: country.country }) }}
    />
  );
}

function LocalThings({ onThing }: { onThing(thing: string): void }) {
  const things = useLocalThings();
  if (things === null || things.length === 0) return null;
  const tiles = things.map(x => ({ key: x.thing, title: displayLabel(x.thing), count: x.count, cover: x.cover, open: () => onThing(x.thing) }));
  return (
    <PlaceTiles
      title={t("sidemenu.things")}
      summary={t("explore.thingCount", { count: things.length })}
      tiles={tiles}
      back={null}
      placeholder={IconTag}
      testId="explore-local-things"
    />
  );
}

function OfflineExplore({ header, onPlace, onThing }: { header: ReactNode; onPlace(place: LocalPlaceFilter): void; onThing(thing: string): void }) {
  const countries = useLibraryPlaces(true);
  const things = useLocalThings();
  if (countries === null) {
    return (
      <>
        {header}
        <div className="page-loading">
          <Loader size={28} label={t("explore.loading")} />
        </div>
      </>
    );
  }
  return (
    <>
      {header}
      {countries.length === 0 && (things ?? []).length === 0 ? (
        <EmptyState icon={IconCompass} title={t("explore.connectTitle")} description={t("explore.connectOrPlaces")} />
      ) : (
        <div className="explore" data-testid="explore-page">
          {countries.length > 0 && <LocalPlaces countries={countries} onPlace={onPlace} />}
          <LocalThings onThing={onThing} />
        </div>
      )}
    </>
  );
}

export function ExplorePage({
  account,
  onPerson,
  onOpenResult,
  onPlace,
  onThing,
}: {
  account: string | null;
  onPerson(p: SearchPerson): void;
  onOpenResult(c: OpenedResult): void;
  onPlace(place: LocalPlaceFilter): void;
  onThing(thing: string): void;
}) {
  useT();
  const { loaded } = useServerLists(account, true);
  const header = <PageHeader title={t("search.explore")} subtitle={t("search.exploresubtitle")} loading={account !== null && loaded === null} testId="library-title" />;
  if (account === null) return <OfflineExplore header={header} onPlace={onPlace} onThing={onThing} />;
  if (loaded === null) {
    return (
      <>
        {header}
        <div className="page-loading">
          <Loader size={28} label={t("explore.loading")} />
        </div>
      </>
    );
  }
  const { people, places, things } = exploreSections(loaded.lists, serverImage);
  const empty = people.length === 0 && places.length === 0 && things.length === 0;
  return (
    <>
      {header}
      {empty ? (
        <EmptyState icon={IconCompass} title={t("explore.emptyTitle")} description={t("explore.empty")} />
      ) : (
        <div className="explore" data-testid="explore-page">
          {people.length > 0 && (
            <section className="explore-section">
              <div className="explore-heading">
                <h2>{t("sidemenu.people")}</h2>
                <span>{t("explore.peopleCount", { count: people.length })}</span>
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
          <Tiles title={t("sidemenu.places")} summary={t("explore.placeCount", { count: places.length })} tiles={places} placeholder={IconMap2} onOpen={onOpenResult} />
          <Tiles title={t("sidemenu.things")} summary={t("explore.thingCount", { count: things.length })} tiles={things} placeholder={IconTag} onOpen={onOpenResult} />
        </div>
      )}
    </>
  );
}
