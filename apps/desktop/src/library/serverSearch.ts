import { endpoints, type MetadataValue } from "@librephotos/api-client/core";
import { accountKeyOf } from "../albums/pageLoader";
import { currentAccount } from "../albums/useServerPage";
import { favoriteMinRating } from "../edits/photoEdits";
import { remoteMediaUrl } from "../ipc";
import { serverCall } from "../server/errors";
import { client, onSessionChange, serverUrl } from "../server/session";
import type { Collection, SuggestionLists } from "./searchSuggestions";
import { hitOf, type ServerHit } from "./serverHit";

export type LoadedLists = { account: string; lists: SuggestionLists; failed: boolean };

export const accountKey = (): string | null => accountKeyOf(currentAccount());

let listsFor: { account: string; loaded: Promise<LoadedLists> } | null = null;
onSessionChange(() => {
  if (listsFor && listsFor.account !== accountKey()) listsFor = null;
});

const settled = <T>(result: PromiseSettledResult<T[]>): T[] => (result.status === "fulfilled" ? result.value : []);

async function loadLists(account: string): Promise<LoadedLists> {
  const [people, places, things, albums, examples] = await Promise.allSettled([
    serverCall(() => endpoints.fetchPeopleAlbums(client)),
    serverCall(() => endpoints.fetchPlaceAlbumsList(client)),
    serverCall(() => endpoints.fetchThingAlbumsList(client)),
    serverCall(() => endpoints.fetchUserAlbumsList(client)),
    serverCall(() => endpoints.fetchSearchExamples(client)),
  ]);
  const all = [people, places, things, albums, examples];
  return {
    account,
    lists: {
      people: settled(people),
      places: settled(places),
      things: settled(things),
      albums: settled(albums),
      examples: settled(examples),
    },
    failed: all.some(r => r.status === "rejected"),
  };
}

export function suggestionLists(): Promise<LoadedLists> | null {
  const account = accountKey();
  if (account === null) return null;
  if (listsFor?.account !== account) {
    const loaded = loadLists(account).then(result => {
      if (result.failed && listsFor?.account === account) listsFor = null;
      return result;
    });
    listsFor = { account, loaded };
  }
  return listsFor.loaded;
}

export function forgetSuggestionLists(): void {
  listsFor = null;
}

export function serverImage(path: string | null | undefined): string | null {
  if (!path) return null;
  const server = serverUrl();
  if (path.startsWith("http")) return remoteMediaUrl(path);
  return server === null ? null : remoteMediaUrl(`${server.replace(/\/+$/, "")}${path}`);
}

export async function collectionHits(collection: Collection): Promise<ServerHit[]> {
  const favoriteMin = await favoriteMinRating();
  const { id } = collection;
  const album =
    collection.kind === "album"
      ? await serverCall(() => endpoints.fetchUserAlbum(client, id))
      : collection.kind === "place"
        ? await serverCall(() => endpoints.fetchPlaceAlbum(client, id))
        : await serverCall(() => endpoints.fetchThingAlbum(client, id));
  return album.grouped_photos.flatMap(group => group.items).map(photo => hitOf(photo, favoriteMin));
}

export function serverCameraValues(): Promise<MetadataValue[]> {
  return serverCall(() => endpoints.fetchMetadataValues(client, "camera"));
}
