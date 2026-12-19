import type { ApiClient } from "@librephotos/api-client/core";
import { IconLibraryPhoto, IconPlus } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { errorText } from "../lib/infoCache";
import { fetchAlbumList, type AlbumTarget } from "../library/serverApi";
import { Button } from "../ui/Button";
import { TextInput } from "../ui/Inputs";
import { Modal } from "../ui/Modal";
import { SegmentedControl } from "../ui/Toggles";
import type { LibraryFile } from "../library/api";
import { addFileToLocalAlbum, loadLocalAlbums, titleKey, useLocalAlbumsOf } from "./localAlbums";
import "../chrome/edit/Edit.css";

export type PickerAlbum = { id: number; title: string; count: number };
export type PickTarget = { album: PickerAlbum } | { title: string };
export type DestinationKey = "local" | "server";

export type AlbumDestination = {
  key: DestinationKey;
  label: string;
  load(): Promise<PickerAlbum[]>;
  add(target: PickTarget): Promise<void>;
  exclude?: ReadonlySet<number>;
  note?: ReactNode;
};

let lastDestination: DestinationKey | null = null;

export function localDestination(label: string, add: (target: PickTarget) => Promise<void>, exclude?: ReadonlySet<number>): AlbumDestination {
  return {
    key: "local",
    label,
    load: async () => (await loadLocalAlbums()).map(a => ({ id: a.id, title: a.title, count: a.count })),
    add,
    exclude,
  };
}

export function serverDestination(
  label: string,
  api: ApiClient,
  add: (target: AlbumTarget) => Promise<void>,
  exclude?: ReadonlySet<number>,
  note?: ReactNode,
): AlbumDestination {
  return {
    key: "server",
    label,
    load: async () => (await fetchAlbumList(api)).map(a => ({ id: a.id, title: a.title, count: a.photo_count })),
    add,
    exclude,
    note,
  };
}

export function AlbumRow({ title, count }: { title: string; count: number | null }) {
  const t = useT();
  return (
    <>
      <IconLibraryPhoto className="album-icon" size={20} stroke={1.5} aria-hidden="true" />
      <span className="album-text">
        <span className="album-title">{title}</span>
        {count !== null && <span className="album-count">{t("modalalbum.items", { count })}</span>}
      </span>
    </>
  );
}

export function AddToAlbum({
  destinations,
  onClose,
  onAdded,
  onError,
}: {
  destinations: AlbumDestination[];
  onClose(): void;
  onAdded(title: string, destination: DestinationKey): void;
  onError(text: string): void;
}) {
  const t = useT();
  const [chosen, setChosen] = useState<DestinationKey>(() =>
    destinations.find(d => d.key === lastDestination)?.key ?? destinations.find(d => d.key === "server")?.key ?? destinations[0]?.key ?? "local",
  );
  const destination = destinations.find(d => d.key === chosen) ?? destinations[0];
  const [lists, setLists] = useState<Partial<Record<DestinationKey, PickerAlbum[]>>>({});
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const loadRef = useRef(destination?.load);
  loadRef.current = destination?.load;
  useEffect(() => {
    const load = loadRef.current;
    if (!load || lists[chosen] !== undefined) return undefined;
    let live = true;
    load().then(
      list => live && setLists(l => ({ ...l, [chosen]: list })),
      (err: unknown) => {
        if (!live) return;
        setLists(l => ({ ...l, [chosen]: [] }));
        errorRef.current(t("albums.loadFailed", { error: errorText(err) }));
      },
    );
    return () => {
      live = false;
    };
  }, [chosen, lists, t]);
  const albums = lists[chosen] ?? null;
  const name = filter.trim();
  const exclude = destination?.exclude;
  const shown = useMemo(() => {
    const q = titleKey(filter);
    return (albums ?? []).filter(a => !exclude?.has(a.id) && (q === "" || titleKey(a.title).includes(q)));
  }, [albums, filter, exclude]);
  const exactAlbum = (albums ?? []).find(a => titleKey(a.title) === titleKey(name));
  const exact = exactAlbum !== undefined;
  const alreadyIn = exactAlbum !== undefined && exclude?.has(exactAlbum.id) === true;
  if (!destination) return null;
  const pickDestination = (key: DestinationKey) => {
    lastDestination = key;
    setChosen(key);
  };
  const run = (title: string, target: PickTarget) => {
    setBusy(true);
    lastDestination = destination.key;
    destination.add(target).then(
      () => onAdded(title, destination.key),
      (err: unknown) => {
        setBusy(false);
        onError(t("albums.addFailed", { title, error: errorText(err) }));
      },
    );
  };
  return (
    <Modal
      title={t("modalalbum.title")}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          {t("cancel")}
        </Button>
      }
    >
      {destinations.length > 1 && (
        <SegmentedControl<DestinationKey>
          label={t("albums.where")}
          value={destination.key}
          onChange={pickDestination}
          data={destinations.map(d => ({ value: d.key, label: d.label }))}
        />
      )}
      {destination.note && <p className="section-text">{destination.note}</p>}
      <TextInput
        label={t("selectionactions.album")}
        placeholder={t("albums.searchOrName")}
        value={filter}
        autoFocus
        onChange={e => setFilter(e.target.value)}
      />
      <ul className="album-picker" aria-busy={albums === null || busy} data-testid="album-picker">
        {name !== "" && !exact && (
          <li>
            <button type="button" className="album-pick" disabled={busy || albums === null} onClick={() => run(name, { title: name })}>
              <IconPlus className="album-icon" size={20} stroke={1.5} aria-hidden="true" />
              <span className="album-text">
                <span className="album-title">{t("albums.newNamed", { title: name })}</span>
              </span>
            </button>
          </li>
        )}
        {shown.map(a => (
          <li key={a.id}>
            <button type="button" className="album-pick" disabled={busy} onClick={() => run(a.title, { album: a })}>
              <AlbumRow title={a.title} count={a.count} />
            </button>
          </li>
        ))}
        {alreadyIn && <li className="section-text">{t("albums.alreadyInNamed", { title: exactAlbum.title })}</li>}
        {albums !== null && shown.length === 0 && name === "" && (
          <li className="section-text">{(albums.length === 0 ? t("albums.noneYet") : t("albums.noOthers"))}</li>
        )}
      </ul>
    </Modal>
  );
}

export function AddFileToLocalAlbum({
  file,
  onClose,
  notify,
}: {
  file: LibraryFile;
  onClose(): void;
  notify(text: string, kind?: "error"): void;
}) {
  const t = useT();
  const albums = useLocalAlbumsOf(file.id);
  if (albums === null) return null;
  return (
    <AddToAlbum
      destinations={[
        localDestination(
          t("library.thisComputer"),
          target => addFileToLocalAlbum(target, file),
          new Set(albums.map(a => a.id)),
        ),
      ]}
      onClose={onClose}
      onAdded={title => {
        onClose();
        notify(t("albums.addedTo", { title }));
      }}
      onError={text => notify(text, "error")}
    />
  );
}
