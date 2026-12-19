import {
  IconAlbum,
  IconAlertTriangle,
  IconChevronRight,
  IconExternalLink,
  IconMapPin,
  IconPhoto,
  IconSettingsAutomation,
  IconTags,
  IconUser,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import type { Notify } from "../chrome/Overlays";
import { faceUrl, squareThumbnailUrl } from "@librephotos/api-client/core";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { favoriteMinRating } from "../edits/photoEdits";
import { t, useT } from "../i18n";
import { openServerPage, remoteMediaUrl } from "../ipc";
import { errorText } from "../lib/infoCache";
import { Grid } from "../library/Grid";
import type { ServerHit } from "../library/serverHit";
import { Button, Loader } from "../ui/Button";
import { EmptyState } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import { serverSource, type ViewerSource } from "../viewer/source";
import { BackTitle, CardGrid } from "./CardGrid";
import { ALBUM_KINDS, fetchAlbumCards, fetchAlbumPhotos, webPathOf, type AlbumCard, type AlbumKind, type AlbumPhotos } from "./data";
import { albumErrorOf } from "./errors";
import { LocalAlbumPage, LocalHubSection, LocalListPage, LocalThingsHubSection, NewAlbumButton, NewAlbumModal, type LocalRoute } from "./LocalAlbumViews";
import { useLocalAlbums } from "./localAlbums";
import { LocalEventPage, LocalEventsHubSection, LocalEventsListPage, type EventRoute } from "./LocalEventViews";
import type { PageState } from "./pageLoader";
import { currentAccount, pageCache, useServerPage } from "./useServerPage";
import "../library/Pages.css";
import "./Albums.css";

export type AlbumsRoute =
  | { view: "hub" }
  | { view: "list"; kind: AlbumKind }
  | { view: "detail"; kind: AlbumKind; id: number; title: string }
  | LocalRoute
  | EventRoute;

export const KIND_TEXT = {
  user: {
    title: "sidemenu.myalbums",
    icon: IconAlbum,
    count: "explore.albumCount",
    emptyTitle: "emptystate.useralbums.title",
    emptyDescription: "albumsPage.emptyUser",
    loading: "albumsPage.loadingUser",
    showAll: "albumsPage.showAllUser",
  },
  person: {
    title: "sidemenu.people",
    icon: IconUsers,
    count: "explore.peopleCount",
    emptyTitle: "emptystate.people.title",
    emptyDescription: "albumsPage.emptyPeople",
    loading: "albumsPage.loadingPeople",
    showAll: "albumsPage.showAllPeople",
  },
  event: {
    title: "albumsPage.events",
    icon: IconSettingsAutomation,
    count: "explore.eventCount",
    emptyTitle: "emptystate.events.title",
    emptyDescription: "albumsPage.emptyEvents",
    loading: "albumsPage.loadingEvents",
    showAll: "albumsPage.showAllEvents",
  },
  place: {
    title: "sidemenu.places",
    icon: IconMapPin,
    count: "explore.placeCount",
    emptyTitle: "emptystate.places.title",
    emptyDescription: "emptystate.places.description",
    loading: "albumsPage.loadingPlaces",
    showAll: "albumsPage.showAllPlaces",
  },
  thing: {
    title: "sidemenu.things",
    icon: IconTags,
    count: "explore.thingCount",
    emptyTitle: "emptystate.things.title",
    emptyDescription: "emptystate.things.description",
    loading: "albumsPage.loadingThings",
    showAll: "albumsPage.showAllThings",
  },
} as const satisfies Record<AlbumKind, { title: string; icon: Icon; count: string; emptyTitle: string; emptyDescription: string; loading: string; showAll: string }>;

const photoCount = (n: number) => t("count.photos", { count: n });

const PHOTOS_CACHE_HITS = 100_000;
const cardsCache = pageCache<AlbumCard[]>();
const photosCache = pageCache<AlbumPhotos>(PHOTOS_CACHE_HITS, album => Math.max(1, album.photos.length));

function openInWeb(path: string, notify: (text: string, kind?: "error") => void) {
  openServerPage(path).catch((err: unknown) => notify(t("server.openWebFailed", { error: errorText(err) }), "error"));
}

function coverSrc(card: AlbumCard): { face: string | null; cover: string | null } {
  const account = currentAccount();
  if (account === null) return { face: null, cover: null };
  return {
    face: card.face ? remoteMediaUrl(faceUrl(account.server, card.face)) : null,
    cover: card.cover ? remoteMediaUrl(squareThumbnailUrl(account.server, card.cover.imageHash)) : null,
  };
}

function CardImage({ card }: { card: AlbumCard }) {
  const { face, cover } = coverSrc(card);
  const [failed, setFailed] = useState<string[]>([]);
  const src = [face, cover].find((s): s is string => s !== null && !failed.includes(s)) ?? null;
  const [loaded, setLoaded] = useState<string | null>(null);
  if (src === null) {
    const Placeholder = card.kind === "person" ? IconUser : KIND_TEXT[card.kind].icon;
    return (
      <span className="albums-card-placeholder">
        <Placeholder size={36} stroke={1.5} aria-hidden="true" />
      </span>
    );
  }
  return (
    <img
      key={src}
      src={src}
      alt=""
      decoding="async"
      draggable={false}
      className={loaded === src ? "loaded" : undefined}
      onLoad={() => setLoaded(src)}
      onError={() => setFailed(f => [...f, src])}
    />
  );
}

function AlbumCardButton({ card, onOpen }: { card: AlbumCard; onOpen(card: AlbumCard): void }) {
  return (
    <button
      type="button"
      className={`albums-card${card.kind === "person" ? " portrait" : ""}`}
      onClick={() => onOpen(card)}
      data-testid="albums-card"
    >
      <span className="albums-card-frame">
        <CardImage card={card} />
        <span className="albums-card-scrim" />
        <span className="albums-card-caption">
          <span className="albums-card-title">{card.title}</span>
          {card.kind !== "person" && <span className="albums-card-meta">{photoCount(card.count)}</span>}
        </span>
      </span>
    </button>
  );
}

function ErrorBlock({ error, onRetry, compact }: { error: unknown; onRetry(): void; compact?: boolean }) {
  useT();
  const { title, description } = albumErrorOf(error, null);
  if (compact) {
    return (
      <div className="albums-row-note" role="alert">
        <IconAlertTriangle size={16} stroke={1.75} aria-hidden="true" />
        <span>{title}</span>
        <Button variant="subtle" size="compact" onClick={onRetry}>
          {t("errorstate.retry")}
        </Button>
      </div>
    );
  }
  return (
    <EmptyState icon={IconAlertTriangle} title={title} description={description} testId="albums-error">
      <Button variant="light" onClick={onRetry}>
        {t("errorstate.retry")}
      </Button>
    </EmptyState>
  );
}

function useCards(kind: AlbumKind): [PageState<AlbumCard[]>, () => void] {
  const load = useCallback((api: Parameters<typeof fetchAlbumCards>[0]) => fetchAlbumCards(api, kind), [kind]);
  const [state, retry] = useServerPage(kind, load, cardsCache);
  return [state, retry];
}

function HubSection({ kind, onRoute }: { kind: AlbumKind; onRoute(route: AlbumsRoute): void }) {
  useT();
  const [state, retry] = useCards(kind);
  const text = KIND_TEXT[kind];
  const cards = state.status === "ready" ? state.data : null;
  const openCard = (card: AlbumCard) => onRoute({ view: "detail", kind, id: card.id, title: card.title });
  let body: ReactNode;
  if (state.status === "error") body = <ErrorBlock error={state.error} onRetry={retry} compact />;
  else if (cards === null)
    body = (
      <div className={`albums-row${kind === "person" ? " people" : ""}`} aria-busy="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="albums-card-skeleton skeleton" />
        ))}
      </div>
    );
  else if (cards.length === 0) body = <div className="albums-row-note">{t(text.emptyTitle)}</div>;
  else
    body = (
      <div className={`albums-row${kind === "person" ? " people" : ""}`}>
        {cards.slice(0, 16).map(card => (
          <AlbumCardButton key={card.id} card={card} onOpen={openCard} />
        ))}
      </div>
    );
  return (
    <section className="albums-section" data-testid={`albums-section-${kind}`}>
      <button type="button" className="albums-section-head" onClick={() => onRoute({ view: "list", kind })}>
        <h2 className="albums-section-title">{t(text.title)}</h2>
        <span className="albums-section-meta">
          {cards !== null && <span>{t(text.count, { count: cards.length })}</span>}
          {cards !== null && <span aria-hidden="true">·</span>}
          <span className="albums-section-all">
            {t("explore.viewAll")}
            <IconChevronRight size={14} stroke={2} aria-hidden="true" />
          </span>
        </span>
      </button>
      {body}
    </section>
  );
}

function Hub({
  connected,
  onRoute,
  onThing,
  notify,
}: {
  connected: boolean;
  onRoute(route: AlbumsRoute): void;
  onThing(thing: string): void;
  notify(text: string, kind?: "error"): void;
}) {
  useT();
  const [creating, setCreating] = useState(false);
  const albums = useLocalAlbums();
  return (
    <>
      <PageHeader
        title={t("sidemenu.albums")}
        testId="library-title"
        actions={
          <div className="page-toolbar">
            <NewAlbumButton onClick={() => setCreating(true)} />
            {connected && (
              <Button variant="neutral" leftIcon={IconExternalLink} onClick={() => openInWeb("/album", notify)}>
                {t("albumsPage.openInWeb")}
              </Button>
            )}
          </div>
        }
      />
      <div className="page-scroll">
        <div className="page-body albums-hub">
          <LocalHubSection connected={connected} onRoute={onRoute} onNew={() => setCreating(true)} />
          <LocalEventsHubSection connected={connected} onRoute={onRoute} />
          {connected && ALBUM_KINDS.map(kind => <HubSection key={kind} kind={kind} onRoute={onRoute} />)}
          {!connected && <LocalThingsHubSection onThing={onThing} />}
        </div>
      </div>
      {creating && (
        <NewAlbumModal
          albums={albums ?? []}
          onClose={() => setCreating(false)}
          onCreated={album => {
            setCreating(false);
            onRoute({ view: "local", id: album.id, title: album.title });
          }}
        />
      )}
    </>
  );
}

function ListPage({
  kind,
  onRoute,
  notify,
}: {
  kind: AlbumKind;
  onRoute(route: AlbumsRoute): void;
  notify(text: string, kind?: "error"): void;
}) {
  useT();
  const [state, retry] = useCards(kind);
  const text = KIND_TEXT[kind];
  const cards = state.status === "ready" ? state.data : null;
  let body: ReactNode;
  if (state.status === "error") body = <ErrorBlock error={state.error} onRetry={retry} />;
  else if (cards === null)
    body = (
      <div className="page-loading">
        <Loader size={28} label={t(text.loading)} />
      </div>
    );
  else if (cards.length === 0)
    body = <EmptyState icon={text.icon} title={t(text.emptyTitle)} description={t(text.emptyDescription)} testId="albums-empty" />;
  else
    body = (
      <CardGrid
        count={cards.length}
        people={kind === "person"}
        render={(first, end) =>
          cards.slice(first, end).map(card => (
            <AlbumCardButton key={card.id} card={card} onOpen={c => onRoute({ view: "detail", kind, id: c.id, title: c.title })} />
          ))
        }
      />
    );
  return (
    <>
      <PageHeader
        title={<BackTitle title={t(text.title)} back={t("sidemenu.albums")} onBack={() => onRoute({ view: "hub" })} />}
        subtitle={cards === null ? undefined : t(text.count, { count: cards.length })}
        loading={state.status === "loading"}
        testId="library-title"
        actions={
          <Button variant="neutral" leftIcon={IconExternalLink} onClick={() => openInWeb(webPathOf(kind), notify)}>
            {t("albumsPage.openInWeb")}
          </Button>
        }
      />
      {body}
    </>
  );
}

function DetailPage({
  route,
  onRoute,
  onOpen,
  notify,
}: {
  route: Extract<AlbumsRoute, { view: "detail" }>;
  onRoute(route: AlbumsRoute): void;
  onOpen(source: ViewerSource): void;
  notify(text: string, kind?: "error"): void;
}) {
  useT();
  const { kind, id } = route;
  const load = useCallback(
    async (api: Parameters<typeof fetchAlbumPhotos>[0], emit: (p: AlbumPhotos) => void, live: () => boolean) =>
      fetchAlbumPhotos(api, kind, id, await favoriteMinRating(), emit, live),
    [kind, id],
  );
  const [state, retry, keep] = useServerPage(`${kind}:${id}`, load, photosCache);
  const album = state.status === "ready" ? state.data : state.status === "loading" ? state.partial : null;
  const title = album?.title ?? route.title;
  const hits: ServerHit[] = useMemo(() => album?.photos ?? [], [album]);
  const open = useCallback(
    (hit: ServerHit) => {
      const account = currentAccount();
      const at = hits.indexOf(hit);
      if (account === null || at < 0) return;
      const source = serverSource(title, hits, at, account);
      if (state.status === "ready") return onOpen(source);
      onOpen({ ...source, more: keep().then(whole => serverSource(whole.title, whole.photos, 0, account).files) });
    },
    [hits, onOpen, title, state.status, keep],
  );
  const text = KIND_TEXT[kind];
  let body: ReactNode;
  if (state.status === "error") {
    const { title: errTitle, description, notFound } = albumErrorOf(state.error, kind);
    body = (
      <EmptyState icon={notFound ? text.icon : IconAlertTriangle} title={errTitle} description={description} testId="albums-error">
        {!notFound && (
          <Button variant="light" onClick={retry}>
            {t("errorstate.retry")}
          </Button>
        )}
        <Button variant="subtle" onClick={() => onRoute({ view: "list", kind })}>
          {t(text.showAll)}
        </Button>
      </EmptyState>
    );
  } else if (album === null) {
    body = (
      <div className="page-loading">
        <Loader size={28} label={t("albumsPage.loading", { title })} />
      </div>
    );
  } else if (album.photos.length === 0 && state.status === "ready") {
    body = <EmptyState icon={IconPhoto} title={t("useralbum.empty.title")} description={t("albumsPage.emptyAlbum")} testId="albums-empty" />;
  } else {
    body = <Grid files={[]} showRemote={false} onOpen={() => undefined} scrollKey={`${kind}:${id}`} remote={hits} onOpenRemote={open} remoteBadge={false} />;
  }
  const kindTitle = t(text.title);
  const loaded = album === null ? null : album.done ? photoCount(album.photos.length) : t("albumsPage.loadedOf", { loaded: photoCount(album.photos.length), total: album.total });
  const subtitle = loaded === null ? kindTitle : `${kindTitle} · ${loaded}`;
  return (
    <>
      <PageHeader
        title={<BackTitle title={title} back={kindTitle} onBack={() => onRoute({ view: "list", kind })} />}
        subtitle={subtitle}
        loading={state.status === "loading"}
        testId="library-title"
        actions={
          <Button variant="neutral" leftIcon={IconExternalLink} onClick={() => openInWeb(webPathOf(kind, id), notify)}>
            {t("albumsPage.openInWeb")}
          </Button>
        }
      />
      {body}
    </>
  );
}

export function AlbumsView({
  route,
  connected,
  onRoute,
  onOpen,
  onThing,
  notify,
}: {
  route: AlbumsRoute;
  connected: boolean;
  onRoute(route: AlbumsRoute): void;
  onOpen(source: ViewerSource): void;
  onThing(thing: string): void;
  notify: Notify;
}) {
  switch (route.view) {
    case "hub":
      return <Hub connected={connected} onRoute={onRoute} onThing={onThing} notify={notify} />;
    case "localList":
      return <LocalListPage connected={connected} onRoute={onRoute} onHub={() => onRoute({ view: "hub" })} />;
    case "local":
      return <LocalAlbumPage key={route.id} id={route.id} title={route.title} connected={connected} onRoute={onRoute} onOpen={onOpen} notify={notify} />;
    case "localEvents":
      return <LocalEventsListPage connected={connected} onRoute={onRoute} onHub={() => onRoute({ view: "hub" })} />;
    case "localEvent":
      return <LocalEventPage key={route.id} id={route.id} title={route.title} connected={connected} onRoute={onRoute} onOpen={onOpen} notify={notify} />;
    case "list":
      return connected ? <ListPage key={route.kind} kind={route.kind} onRoute={onRoute} notify={notify} /> : <Hub connected={false} onRoute={onRoute} onThing={onThing} notify={notify} />;
    case "detail":
      return connected ? (
        <DetailPage key={`${route.kind}:${route.id}`} route={route} onRoute={onRoute} onOpen={onOpen} notify={notify} />
      ) : (
        <Hub connected={false} onRoute={onRoute} onThing={onThing} notify={notify} />
      );
  }
}
