import { IconChevronRight, IconPhoto, IconPlayerPlay, IconSettingsAutomation } from "@tabler/icons-react";
import { useCallback, type ReactNode } from "react";
import { t, useFormatLocale, useT } from "../i18n";
import { Grid } from "../library/Grid";
import { dayLabel } from "../library/dates";
import { SelectButton, SelectionBar } from "../library/SelectionBar";
import { useLibrarySelection } from "../library/useLibrarySelection";
import { Button, Loader } from "../ui/Button";
import { EmptyState } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import type { ViewerSource } from "../viewer/source";
import { BackTitle, CardGrid } from "./CardGrid";
import { formatEventDaySpan, formatEventTitle } from "./eventTitle";
import { CoverImage } from "./LocalAlbumViews";
import { useLocalEventPage, useLocalEvents, type LocalEvent } from "./localEvents";

export type EventRoute = { view: "localEvents" } | { view: "localEvent"; id: number; title: string };

type Notify = (text: string, kind?: "error") => void;

const photoCount = (n: number) => t("count.photos", { count: n });
const HUB_CARDS = 16;

export function eventsSectionTitle(connected: boolean): string {
  return connected ? t("albumsPage.eventsOnThisComputer") : t("albumsPage.events");
}

function LocalEventCard({ event, onOpen }: { event: LocalEvent; onOpen(event: LocalEvent, title: string): void }) {
  useFormatLocale();
  const title = formatEventTitle(event.parts);
  return (
    <button type="button" className="albums-card" onClick={() => onOpen(event, title)} data-testid="local-event-card">
      <span className="albums-card-frame">
        <CoverImage cover={event.cover} icon={IconSettingsAutomation} />
        <span className="albums-card-scrim" />
        <span className="albums-card-caption">
          <span className="albums-card-title">{title}</span>
          <span className="albums-card-meta">{`${dayLabel(event.startMs)} · ${photoCount(event.count)}`}</span>
        </span>
      </span>
    </button>
  );
}

const openRoute = (onRoute: (route: EventRoute) => void) => (event: LocalEvent, title: string) => onRoute({ view: "localEvent", id: event.id, title });

export function LocalEventsHubSection({ connected, onRoute }: { connected: boolean; onRoute(route: EventRoute): void }) {
  useT();
  const events = useLocalEvents();
  if (connected && events !== null && events.length === 0) return null;
  let body: ReactNode;
  if (events === null)
    body = (
      <div className="albums-row" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="albums-card-skeleton skeleton" />
        ))}
      </div>
    );
  else if (events.length === 0) body = <div className="albums-row-note">{t("albumsPage.emptyLocalEvents")}</div>;
  else
    body = (
      <div className="albums-row">
        {events.slice(0, HUB_CARDS).map(event => (
          <LocalEventCard key={event.id} event={event} onOpen={openRoute(onRoute)} />
        ))}
      </div>
    );
  return (
    <section className="albums-section" data-testid="albums-section-local-events">
      <button type="button" className="albums-section-head" onClick={() => onRoute({ view: "localEvents" })}>
        <h2 className="albums-section-title">{eventsSectionTitle(connected)}</h2>
        <span className="albums-section-meta">
          {events !== null && <span>{t("explore.eventCount", { count: events.length })}</span>}
          {events !== null && <span aria-hidden="true">·</span>}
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

export function LocalEventsListPage({ connected, onRoute, onHub }: { connected: boolean; onRoute(route: EventRoute): void; onHub(): void }) {
  useT();
  const events = useLocalEvents();
  let body: ReactNode;
  if (events === null)
    body = (
      <div className="page-loading">
        <Loader size={28} label={t("albumsPage.loadingEvents")} />
      </div>
    );
  else if (events.length === 0)
    body = <EmptyState icon={IconSettingsAutomation} title={t("emptystate.events.title")} description={t("albumsPage.emptyLocalEvents")} testId="albums-empty" />;
  else
    body = (
      <CardGrid
        count={events.length}
        people={false}
        render={(first, end) => events.slice(first, end).map(event => <LocalEventCard key={event.id} event={event} onOpen={openRoute(onRoute)} />)}
      />
    );
  return (
    <>
      <PageHeader
        title={<BackTitle title={eventsSectionTitle(connected)} back={t("sidemenu.albums")} onBack={onHub} />}
        subtitle={events === null ? undefined : t("explore.eventCount", { count: events.length })}
        testId="library-title"
      />
      {body}
    </>
  );
}

export function LocalEventPage({
  id,
  title: routeTitle,
  connected,
  onRoute,
  onOpen,
  notify,
}: {
  id: number;
  title: string;
  connected: boolean;
  onRoute(route: EventRoute): void;
  onOpen(source: ViewerSource): void;
  notify: Notify;
}) {
  useT();
  useFormatLocale();
  const page = useLocalEventPage(id);
  const event = page?.event ?? null;
  const files = page?.files ?? [];
  const title = event ? formatEventTitle(event.parts) : routeTitle;
  const sel = useLibrarySelection(files, event !== null, `local-event:${id}`, notify);
  const back = eventsSectionTitle(connected);
  const toList = () => onRoute({ view: "localEvents" });
  const open = useCallback((index: number) => onOpen({ title, files, index }), [onOpen, title, files]);
  const slideshow = () => onOpen({ title, files, index: 0, slideshow: true });

  let body: ReactNode;
  if (page === null)
    body = (
      <div className="page-loading">
        <Loader size={28} label={t("albumsPage.loading", { title })} />
      </div>
    );
  else if (event === null)
    body = (
      <EmptyState icon={IconSettingsAutomation} title={t("albumsPage.eventGone")} description={t("albumsPage.eventGoneHint")} testId="albums-error">
        <Button variant="subtle" onClick={toList}>
          {t("albumsPage.showAllEvents")}
        </Button>
      </EmptyState>
    );
  else if (files.length === 0)
    body = <EmptyState icon={IconPhoto} title={t("useralbum.empty.title")} description={t("albumsPage.eventGoneHint")} testId="albums-empty" />;
  else
    body = (
      <>
        {(sel.selection.selecting || sel.job !== null) && <SelectionBar sel={sel} total={files.length} connected={connected} notify={notify} />}
        <Grid files={files} showRemote={connected} onOpen={open} scrollKey={`local-event:${id}`} selection={sel.grid} />
      </>
    );

  const meta = event === null ? back : [formatEventDaySpan(event.startMs, event.endMs), photoCount(files.length)].join(" · ");
  return (
    <>
      <PageHeader
        title={<BackTitle title={title} back={back} onBack={toList} />}
        subtitle={meta}
        loading={page === null}
        testId="library-title"
        actions={
          event &&
          files.length > 0 && (
            <div className="page-toolbar">
              <SelectButton
                selecting={sel.selection.selecting}
                onToggle={() => sel.dispatch(sel.selection.selecting ? { type: "clear" } : { type: "enter" })}
              />
              <Button variant="neutral" leftIcon={IconPlayerPlay} onClick={slideshow} data-testid="event-slideshow">
                {t("lightbox.controls.slideshow")}
              </Button>
            </div>
          )
        }
      />
      {body}
    </>
  );
}
