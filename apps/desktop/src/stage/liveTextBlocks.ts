import { createLiveStore } from "../db/live";
import type { FileEntry } from "../ipc";
import { libraryTextOf } from "../library/api";
import { textFeature, useFeature } from "../smart/state";
import { useServerPhoto } from "../viewer/serverPhoto";
import { isServerEntry } from "../viewer/source";
import type { LiveTextBlock } from "./placeText";
import { tokenOf } from "./useProgressiveImage";

const NO_BLOCKS: readonly LiveTextBlock[] = [];
const TEXT_GAP_MS = 2000;
const store = createLiveStore<readonly LiveTextBlock[]>(NO_BLOCKS, 8, TEXT_GAP_MS);

export function useLiveTextBlocks(file: FileEntry | null): readonly LiveTextBlock[] {
  const { enabled } = useFeature(textFeature);
  const server = isServerEntry(file);
  const local = enabled && !server && file !== null && file.kind !== "video" ? file : null;
  const [own] = store.use(local ? `text:${tokenOf(local)}` : "text:off", local ? ["local_asset_text"] : [], () =>
    local ? libraryTextOf(local.path) : Promise.resolve(NO_BLOCKS),
  );
  const remote = useServerPhoto(server ? file : null);
  if (server) return remote.status === "ready" ? (remote.data.photo.ocr?.blocks ?? NO_BLOCKS) : NO_BLOCKS;
  return local ? own : NO_BLOCKS;
}

export const selectedLiveText = (): boolean => {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed && selection.anchorNode?.parentElement?.closest(".live-text") != null;
};
