import type { Notify } from "../chrome/Overlays";
import {
  IconAlbum,
  IconCheck,
  IconChevronRight,
  IconDotsVertical,
  IconEdit,
  IconPhoto,
  IconPlayerPlay,
  IconPlus,
  IconSparkles,
  IconTag,
  IconTrash,
  type Icon,
} from "@tabler/icons-react";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { t, useT } from "../i18n";
import { imageUrl, type FileEntry } from "../ipc";
import { errorText } from "../lib/infoCache";
import { Grid } from "../library/Grid";
import { SelectButton, SelectionBar } from "../library/SelectionBar";
import { useLibrarySelection } from "../library/useLibrarySelection";
import type { LibraryFile } from "../library/api";
import { displayLabel } from "../library/searchSuggestions";
import { useLocalThings } from "../smart/LocalSmartSections";
import { Button, Loader } from "../ui/Button";
import { EmptyState } from "../ui/Display";
import { TextInput } from "../ui/Inputs";
import { Menu } from "../ui/Menu";
import { Modal } from "../ui/Modal";
import { PageHeader } from "../ui/PageHeader";
import type { ViewerSource } from "../viewer/source";
import { BackTitle, CardGrid } from "./CardGrid";
import {
  createLocalAlbum,
  deleteLocalAlbum,
  renameLocalAlbum,
  setLocalAlbumCover,
  titleTaken,
  useLocalAlbumPage,
  useLocalAlbums,
  type LocalAlbum,
} from "./localAlbums";


export type LocalRoute = { view: "localList" } | { view: "local"; id: number; title: string };

const photoCount = (n: number) => t("count.photos", { count: n });
const PICKER_PAGE = 60;

export function localSectionTitle(connected: boolean): string {
  return connected ? t("albumsPage.onThisComputer") : t("sidemenu.myalbums");
}

export function CoverImage({ cover, icon: Placeholder = IconAlbum }: { cover: FileEntry | null; icon?: Icon }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const src = cover ? imageUrl(cover, "thumb", 0, 0, "low") : null;
  if (src === null || failed === src) {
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
      onError={() => setFailed(src)}
    />
  );
}

function LocalAlbumCard({ album, onOpen }: { album: LocalAlbum; onOpen(album: LocalAlbum): void }) {
  return (
    <button type="button" className="albums-card" onClick={() => onOpen(album)} data-testid="local-album-card">
      <span className="albums-card-frame">
        <CoverImage cover={album.cover} />
        <span className="albums-card-scrim" />
        <span className="albums-card-caption">
          <span className="albums-card-title">{album.title}</span>
          <span className="albums-card-meta">{photoCount(album.count)}</span>
        </span>
      </span>
    </button>
  );
}

function TitleModal({
  heading,
  label,
  submit,
  initial,
  others,
  onSubmit,
  onClose,
}: {
  heading: string;
  label: string;
  submit: string;
  initial: string;
  others: readonly { id: number; title: string }[];
  onSubmit(title: string): Promise<void>;
  onClose(): void;
}) {
  useT();
  const [title, setTitle] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const name = title.trim();
  const problem = name === "" ? t("errornameblank") : titleTaken(name, others) ? t("useralbum.albumalreadyexists", { name }) : null;
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    if (problem !== null || busy) return;
    setBusy(true);
    onSubmit(name).then(
      () => setBusy(false),
      (err: unknown) => {
        setBusy(false);
        setFailure(errorText(err));
      },
    );
  };
  return (
    <Modal
      title={heading}
      onClose={onClose}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="filled" onClick={() => send()} disabled={(touched && problem !== null) || busy} data-testid="album-title-submit">
            {submit}
          </Button>
        </>
      }
    >
      <form onSubmit={send}>
        <TextInput
          label={label}
          placeholder={t("useralbum.albumplaceholder")}
          value={title}
          autoFocus
          error={(touched || title !== initial) && problem !== null ? problem : (failure ?? undefined)}
          onChange={e => {
            setTitle(e.target.value);
            setTouched(true);
            setFailure(null);
          }}
          data-testid="album-title-input"
        />
      </form>
    </Modal>
  );
}

export function NewAlbumModal({ albums, onCreated, onClose }: { albums: readonly LocalAlbum[]; onCreated(album: { id: number; title: string }): void; onClose(): void }) {
  useT();
  return (
    <TitleModal
      heading={t("useralbum.newalbumtitle")}
      label={t("useralbum.albumplaceholder")}
      submit={t("useralbum.create")}
      initial=""
      others={albums}
      onClose={onClose}
      onSubmit={async title => {
        const made = await createLocalAlbum(title);
        if (made.id === null) throw new Error(t("errors.unknown"));
        onCreated({ id: made.id, title });
      }}
    />
  );
}

export function NewAlbumButton({ onClick }: { onClick(): void }) {
  useT();
  return (
    <Button variant="light" leftIcon={IconPlus} onClick={onClick} data-testid="new-local-album">
      {t("useralbum.newalbum")}
    </Button>
  );
}

function DeleteModal({ album, onDeleted, onClose }: { album: LocalAlbum; onDeleted(): void; onClose(): void }) {
  useT();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const remove = () => {
    setBusy(true);
    deleteLocalAlbum(album.id).then(onDeleted, (err: unknown) => {
      setBusy(false);
      setFailure(t("albumsPage.deleteFailed", { error: errorText(err) }));
    });
  };
  return (
    <Modal
      title={t("useralbum.deletealbumtitle", { title: album.title })}
      onClose={onClose}
      actions={
        <>
          <Button variant="default" onClick={onClose} autoFocus>
            {t("cancel")}
          </Button>
          <Button variant="danger" onClick={remove} disabled={busy} data-testid="album-delete-confirm">
            {t("useralbum.deletealbum")}
          </Button>
        </>
      }
    >
      <p className="section-text">{t("albumsPage.deleteExplanation")}</p>
      {failure && (
        <p className="section-text" role="alert">
          {failure}
        </p>
      )}
    </Modal>
  );
}

function CoverModal({ album, files, onPick, onClose }: { album: LocalAlbum; files: LibraryFile[]; onPick(id: string | null): void; onClose(): void }) {
  useT();
  const [shown, setShown] = useState(PICKER_PAGE);
  const automatic = album.chosenCover === null;
  const more = files.length - shown;
  return (
    <Modal
      title={t("modalalbumcover.title")}
      onClose={onClose}
      width={680}
      actions={
        <Button variant="default" onClick={onClose}>
          {t("cancel")}
        </Button>
      }
    >
      <p className="section-text">{t("modalalbumcover.selectphoto", { album: album.title })}</p>
      <div className="cover-picker" data-testid="cover-picker">
        <button type="button" className="cover-pick automatic" aria-pressed={automatic} onClick={() => onPick(null)}>
          <IconSparkles size={20} aria-hidden="true" />
          <span className="cover-pick-title">{t("modalalbumcover.automatic")}</span>
          <span className="cover-pick-hint">{t("modalalbumcover.automatichint")}</span>
          {automatic && <IconCheck className="cover-pick-mark" size={14} stroke={3} aria-hidden="true" />}
        </button>
        {files.slice(0, shown).map(f => {
          const chosen = f.id === album.chosenCover;
          return (
            <button key={f.id} type="button" className="cover-pick" aria-pressed={chosen} aria-label={f.name} onClick={() => onPick(f.id)}>
              <img src={imageUrl(f, "thumb", 0, 0, "low")} alt="" decoding="async" draggable={false} />
              {chosen && <IconCheck className="cover-pick-mark" size={14} stroke={3} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {more > 0 && (
        <Button variant="subtle" onClick={() => setShown(s => s + PICKER_PAGE)}>
          {t("modalalbumcover.loadmore", { count: Math.min(more, PICKER_PAGE) })}
        </Button>
      )}
    </Modal>
  );
}

export function LocalHubSection({ connected, onRoute, onNew }: { connected: boolean; onRoute(route: LocalRoute): void; onNew(): void }) {
  useT();
  const albums = useLocalAlbums();
  let body: ReactNode;
  if (albums === null)
    body = (
      <div className="albums-row" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="albums-card-skeleton skeleton" />
        ))}
      </div>
    );
  else if (albums.length === 0 && !connected)
    return (
      <EmptyState icon={IconAlbum} title={t("emptystate.useralbums.title")} description={t("albumsPage.emptyLocal")} testId="albums-empty">
        <Button variant="light" leftIcon={IconPlus} onClick={onNew}>
          {t("useralbum.newalbum")}
        </Button>
      </EmptyState>
    );
  else if (albums.length === 0) body = <div className="albums-row-note">{t("albumsPage.emptyLocal")}</div>;
  else
    body = (
      <div className="albums-row">
        {albums.slice(0, 16).map(album => (
          <LocalAlbumCard key={album.id} album={album} onOpen={a => onRoute({ view: "local", id: a.id, title: a.title })} />
        ))}
      </div>
    );
  return (
    <section className="albums-section" data-testid="albums-section-local">
      <button type="button" className="albums-section-head" onClick={() => onRoute({ view: "localList" })}>
        <h2 className="albums-section-title">{localSectionTitle(connected)}</h2>
        <span className="albums-section-meta">
          {albums !== null && <span>{t("explore.albumCount", { count: albums.length })}</span>}
          {albums !== null && <span aria-hidden="true">·</span>}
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

export function LocalThingsHubSection({ onThing }: { onThing(thing: string): void }) {
  useT();
  const things = useLocalThings();
  if (things === null || things.length === 0) return null;
  return (
    <section className="albums-section" data-testid="albums-section-local-things">
      <div className="albums-section-head">
        <h2 className="albums-section-title">{t("sidemenu.things")}</h2>
        <span className="albums-section-meta">
          <span>{t("explore.thingCount", { count: things.length })}</span>
        </span>
      </div>
      <div className="albums-row">
        {things.slice(0, 16).map(x => (
          <button key={x.thing} type="button" className="albums-card" onClick={() => onThing(x.thing)} data-testid="local-thing-card">
            <span className="albums-card-frame">
              <CoverImage cover={x.cover} icon={IconTag} />
              <span className="albums-card-scrim" />
              <span className="albums-card-caption">
                <span className="albums-card-title">{displayLabel(x.thing)}</span>
                <span className="albums-card-meta">{photoCount(x.count)}</span>
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function LocalListPage({ connected, onRoute, onHub }: { connected: boolean; onRoute(route: LocalRoute): void; onHub(): void }) {
  useT();
  const albums = useLocalAlbums();
  const [creating, setCreating] = useState(false);
  const open = (album: { id: number; title: string }) => onRoute({ view: "local", id: album.id, title: album.title });
  let body: ReactNode;
  if (albums === null)
    body = (
      <div className="page-loading">
        <Loader size={28} label={t("albumsPage.loadingUser")} />
      </div>
    );
  else if (albums.length === 0)
    body = (
      <EmptyState icon={IconAlbum} title={t("emptystate.useralbums.title")} description={t("albumsPage.emptyLocal")} testId="albums-empty">
        <Button variant="light" leftIcon={IconPlus} onClick={() => setCreating(true)}>
          {t("useralbum.newalbum")}
        </Button>
      </EmptyState>
    );
  else
    body = (
      <CardGrid
        count={albums.length}
        people={false}
        render={(first, end) => albums.slice(first, end).map(album => <LocalAlbumCard key={album.id} album={album} onOpen={open} />)}
      />
    );
  return (
    <>
      <PageHeader
        title={<BackTitle title={localSectionTitle(connected)} back={t("sidemenu.albums")} onBack={onHub} />}
        subtitle={albums === null ? undefined : t("explore.albumCount", { count: albums.length })}
        testId="library-title"
        actions={<NewAlbumButton onClick={() => setCreating(true)} />}
      />
      {body}
      {creating && (
        <NewAlbumModal
          albums={albums ?? []}
          onClose={() => setCreating(false)}
          onCreated={album => {
            setCreating(false);
            open(album);
          }}
        />
      )}
    </>
  );
}

type AlbumDialog = "rename" | "cover" | "delete" | null;

export function LocalAlbumPage({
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
  onRoute(route: LocalRoute): void;
  onOpen(source: ViewerSource): void;
  notify: Notify;
}) {
  useT();
  const page = useLocalAlbumPage(id);
  const albums = useLocalAlbums();
  const [dialog, setDialog] = useState<AlbumDialog>(null);
  const album = page?.album ?? null;
  const files = page?.files ?? [];
  const title = album?.title ?? routeTitle;
  const sel = useLibrarySelection(files, album !== null, `local-album:${id}`, notify);
  const back = localSectionTitle(connected);
  const toList = () => onRoute({ view: "localList" });
  const open = useCallback((index: number) => onOpen({ title, files, index }), [onOpen, title, files]);
  const slideshow = () => onOpen({ title, files, index: 0, slideshow: true });

  const rename = async (next: string) => {
    const outcome = await renameLocalAlbum(id, next);
    if (outcome === "taken") throw new Error(t("useralbum.albumalreadyexists", { name: next }));
    if (outcome === "missing") throw new Error(t("emptystate.albumnotfound.title"));
    setDialog(null);
    notify(t("toasts.renamealbum", { albumTitle: title, newAlbumTitle: next }));
  };
  const pickCover = (assetId: string | null) => {
    setDialog(null);
    setLocalAlbumCover(id, assetId).then(
      ok => notify(ok ? t("toasts.setcoverphoto") : t("albums.coverGone"), ok ? undefined : "error"),
      (err: unknown) => notify(t("albums.coverFailed", { error: errorText(err) }), "error"),
    );
  };

  let body: ReactNode;
  if (page === null)
    body = (
      <div className="page-loading">
        <Loader size={28} label={t("albumsPage.loading", { title })} />
      </div>
    );
  else if (album === null)
    body = (
      <EmptyState icon={IconAlbum} title={t("emptystate.albumnotfound.title")} description={t("albumsPage.localNotFound")} testId="albums-error">
        <Button variant="subtle" onClick={toList}>
          {t("albumsPage.showAllUser")}
        </Button>
      </EmptyState>
    );
  else if (files.length === 0)
    body = <EmptyState icon={IconPhoto} title={t("useralbum.empty.title")} description={t("albumsPage.emptyLocalAlbum")} testId="albums-empty" />;
  else
    body = (
      <>
        {(sel.selection.selecting || sel.job !== null) && (
          <SelectionBar sel={sel} total={files.length} connected={connected} notify={notify} album={{ id, title }} />
        )}
        <Grid files={files} showRemote={connected} onOpen={open} scrollKey={`local-album:${id}`} selection={sel.grid} />
      </>
    );

  return (
    <>
      <PageHeader
        title={<BackTitle title={title} back={back} onBack={toList} />}
        subtitle={album === null ? back : `${back} · ${photoCount(files.length)}`}
        loading={page === null}
        testId="library-title"
        actions={
          album && (
            <div className="page-toolbar">
              {files.length > 0 && (
                <SelectButton
                  selecting={sel.selection.selecting}
                  onToggle={() => sel.dispatch(sel.selection.selecting ? { type: "clear" } : { type: "enter" })}
                />
              )}
              {files.length > 0 && (
                <Button variant="neutral" leftIcon={IconPlayerPlay} onClick={slideshow} data-testid="album-slideshow">
                  {t("lightbox.controls.slideshow")}
                </Button>
              )}
              <Menu
                label={t("useralbum.albumActions")}
                icon={IconDotsVertical}
                groups={[
                  [
                    { icon: IconEdit, label: t("rename"), onSelect: () => setDialog("rename"), testId: "album-rename" },
                    { icon: IconPhoto, label: t("modalalbumcover.menuitem"), onSelect: () => setDialog("cover"), disabled: files.length === 0, testId: "album-cover" },
                  ],
                  [{ icon: IconTrash, label: t("useralbum.deletealbum"), onSelect: () => setDialog("delete"), danger: true, testId: "album-delete" }],
                ]}
              />
            </div>
          )
        }
      />
      {body}
      {album && dialog === "rename" && (
        <TitleModal
          heading={t("useralbum.renamealbum")}
          label={t("useralbum.albumplaceholder")}
          submit={t("rename")}
          initial={album.title}
          others={(albums ?? []).filter(a => a.id !== id)}
          onSubmit={rename}
          onClose={() => setDialog(null)}
        />
      )}
      {album && dialog === "cover" && <CoverModal album={album} files={files} onPick={pickCover} onClose={() => setDialog(null)} />}
      {album && dialog === "delete" && (
        <DeleteModal
          album={album}
          onClose={() => setDialog(null)}
          onDeleted={() => {
            setDialog(null);
            notify(t("toasts.deletealbum", { albumTitle: album.title }));
            toList();
          }}
        />
      )}
    </>
  );
}
