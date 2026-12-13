import { useEffect, useState } from "react";
import { createLiveStore } from "../db/live";
import { useT } from "../i18n";
import { imageUrl } from "../ipc";
import { libraryThings, libraryThingsOf, librarySimilar, type LibraryFile, type ThingTile } from "../library/api";
import { Badge } from "../ui/Display";
import { Section } from "../ui/Panel";
import type { ViewerSource } from "../viewer/source";
import { smartFeature, useFeature } from "./state";
import "../chrome/server/Sections.css";
import "../library/Library.css";

const SIMILAR_SHOWN = 6;
const THINGS_SHOWN = 16;
const THING_TABLES = ["local_asset_thing", "local_asset_smart"] as const;
const THINGS_GAP_MS = 10_000;

const thingsOfStore = createLiveStore<string[]>([], 8);
const thingsStore = createLiveStore<ThingTile[] | null>(null, 2, THINGS_GAP_MS);

export function useLocalThingsOf(path: string, on: boolean): string[] {
  return thingsOfStore.use(on ? `things:${path}` : "things:off", on ? THING_TABLES : [], () => (on ? libraryThingsOf(path) : Promise.resolve([])))[0];
}

export function useLocalThings(): ThingTile[] | null {
  const { enabled } = useFeature(smartFeature);
  return thingsStore.use(enabled ? "things" : "things:off", enabled ? THING_TABLES : [], () => (enabled ? libraryThings() : Promise.resolve(null)))[0];
}

export function LocalThingsSection({ path }: { path: string }) {
  const t = useT();
  const { enabled } = useFeature(smartFeature);
  const things = useLocalThingsOf(path, enabled);
  if (things.length === 0) return null;
  return (
    <Section title={t("sidemenu.things")}>
      <div className="lp-remote-tags" aria-label={t("smartSearch.thingsFound")} data-testid="local-things">
        {things.slice(0, THINGS_SHOWN).map(thing => (
          <Badge key={thing} tone="gray">
            {thing}
          </Badge>
        ))}
      </div>
    </Section>
  );
}

export function LocalSimilarSection({ file, onOpen }: { file: LibraryFile; onOpen(source: ViewerSource): void }) {
  const t = useT();
  const { enabled, pack } = useFeature(smartFeature);
  const ready = enabled && pack?.state === "ready";
  const [similar, setSimilar] = useState<{ id: string; files: LibraryFile[] } | null>(null);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    librarySimilar(file).then(
      files => live && setSimilar({ id: file.id, files }),
      () => live && setSimilar({ id: file.id, files: [] }),
    );
    return () => {
      live = false;
    };
  }, [file, ready]);
  const files = ready && similar?.id === file.id ? similar.files : [];
  if (files.length === 0) return null;
  const shown = files.slice(0, SIMILAR_SHOWN);
  const title = t("lightbox.sidebar.similarphotos");
  return (
    <Section title={title}>
      <div className="server-thumbs three" data-testid="similar-photos">
        {shown.map((f, i) => (
          <button
            key={f.id}
            type="button"
            className="server-thumb"
            aria-label={t("photoofcount", { index: i + 1, count: shown.length })}
            onClick={() => onOpen({ title, files, index: i })}
          >
            <img src={imageUrl(f, "thumb", 0, 0, "low")} alt="" loading="lazy" draggable={false} />
          </button>
        ))}
      </div>
    </Section>
  );
}
