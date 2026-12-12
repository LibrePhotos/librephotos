import {
  IconAlbum,
  IconAlertTriangle,
  IconArrowLeft,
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
import { faceUrl, squareThumbnailUrl } from "@librephotos/api-client/core";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { favoriteMinRating } from "../edits/photoEdits";
import { t, useT } from "../i18n";
import { openServerPage, remoteMediaUrl } from "../ipc";
import { errorText } from "../lib/infoCache";
import { Grid } from "../library/Grid";
import type { ServerHit } from "../library/serverHit";
import { Button, Loader } from "../ui/Button";
import { EmptyState } from "../ui/Display";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/PageHeader";
import { serverSource, type ViewerSource } from "../viewer/source";
import { cardWindow } from "./cardWindow";
import { ALBUM_KINDS, fetchAlbumCards, fetchAlbumPhotos, webPathOf, type AlbumCard, type AlbumKind, type AlbumPhotos } from "./data";
import { albumErrorOf } from "./errors";
import type { PageState } from "./pageLoader";
import { currentAccount, pageCache, useServerPage } from "./useServerPage";
import "../library/Pages.css";
import "./Albums.css";

export type AlbumsRoute =
  | { view: "hub" }
  | { view: "list"; kind: AlbumKind }
  | { view: "detail"; kind: AlbumKind; id: number; title: string };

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

const CARD_GAP = 16;
const CARD_OVERSCAN = 2;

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

function CardGrid({ cards, kind, onOpen }: { cards: AlbumCard[]; kind: AlbumKind; onOpen(card: AlbumCard): void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, viewport: 0, width: 0 });
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const grid = gridRef.current;
    if (!scroller || !grid) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      const next = { top: scroller.scrollTop - grid.offsetTop, viewport: scroller.clientHeight, width: grid.clientWidth };
      setView(prev => (prev.top === next.top && prev.viewport === next.viewport && prev.width === next.width ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    const ro = new ResizeObserver(schedule);
    ro.observe(scroller);
    ro.observe(grid);
    scroller.addEventListener("scroll", schedule, { passive: true });
    return () => {
      ro.disconnect();
      scroller.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  const people = kind === "person";
  const w = cardWindow({
    count: cards.length,
    width: view.width,
    minWidth: people ? 120 : 160,
    gap: CARD_GAP,
    ratio: people ? 4 / 3 : 1,
    top: view.top,
    viewport: view.viewport,
    overscan: CARD_OVERSCAN,
  });
  return (
    <div className="page-scroll albums-scroll" ref={scrollRef}>
      <div className="page-body">
        <div className="albums-window" ref={gridRef} style={{ height: w.height }}>
          <div
            className={`albums-grid${people ? " people" : ""}`}
            style={{ transform: `translateY(${w.offset}px)`, gridTemplateColumns: `repeat(${w.columns}, minmax(0, 1fr))` }}
          >
            {cards.slice(w.first, w.end).map(card => (
              <AlbumCardButton key={card.id} card={card} onOpen={onOpen} />
            ))}
          </div>
        </div>
      </div>
    </div>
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

function Hub({ onRoute, notify }: { onRoute(route: AlbumsRoute): void; notify(text: string, kind?: "error"): void }) {
  useT();
  return (
    <>
      <PageHeader
        title={t("sidemenu.albums")}
        testId="library-title"
        actions={
          <Button variant="neutral" leftIcon={IconExternalLink} onClick={() => openInWeb("/album", notify)}>
            {t("albumsPage.openInWeb")}
          </Button>
        }
      />
      <div className="page-scroll">
        <div className="page-body albums-hub">
          {ALBUM_KINDS.map(kind => (
            <HubSection key={kind} kind={kind} onRoute={onRoute} />
          ))}
        </div>
      </div>
    </>
  );
}

function BackTitle({ title, back, onBack }: { title: string; back: string; onBack(): void }) {
  return (
    <span className="albums-title">
      <IconButton icon={IconArrowLeft} label={t("albumsPage.backTo", { back })} onClick={onBack} size="sm" />
      <span>{title}</span>
    </span>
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
    body = <CardGrid cards={cards} kind={kind} onOpen={c => onRoute({ view: "detail", kind, id: c.id, title: c.title })} />;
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
  onRoute,
  onOpen,
  notify,
}: {
  route: AlbumsRoute;
  onRoute(route: AlbumsRoute): void;
  onOpen(source: ViewerSource): void;
  notify(text: string, kind?: "error"): void;
}) {
  switch (route.view) {
    case "hub":
      return <Hub onRoute={onRoute} notify={notify} />;
    case "list":
      return <ListPage key={route.kind} kind={route.kind} onRoute={onRoute} notify={notify} />;
    case "detail":
      return <DetailPage key={`${route.kind}:${route.id}`} route={route} onRoute={onRoute} onOpen={onOpen} notify={notify} />;
  }
}
