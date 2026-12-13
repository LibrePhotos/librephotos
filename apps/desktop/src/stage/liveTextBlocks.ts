import { useState } from "react";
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
const TEXT_TABLES = ["local_asset_text", "local_asset"] as const;

type TextOf = { token: string | null; blocks: readonly LiveTextBlock[] };

const NO_TEXT: TextOf = { token: null, blocks: NO_BLOCKS };
const store = createLiveStore<TextOf>(NO_TEXT, 8, TEXT_GAP_MS);

async function textOf(file: FileEntry): Promise<TextOf> {
  return { token: tokenOf(file), blocks: await libraryTextOf(file.path, file.modifiedMs) };
}

function useLiveTextBlocks(file: FileEntry | null): readonly LiveTextBlock[] {
  const { enabled } = useFeature(textFeature);
  const server = isServerEntry(file);
  const local = enabled && !server && file !== null && file.kind !== "video" && !file.edit ? file : null;
  const [own] = store.use(local ? `text:${tokenOf(local)}` : "text:off", local ? TEXT_TABLES : [], () => (local ? textOf(local) : Promise.resolve(NO_TEXT)));
  const remote = useServerPhoto(server ? file : null);
  if (server) return remote.status === "ready" ? (remote.data.photo.ocr?.blocks ?? NO_BLOCKS) : NO_BLOCKS;
  return local !== null && own.token === tokenOf(local) ? own.blocks : NO_BLOCKS;
}

export type LiveTextState = { blocks: readonly LiveTextBlock[]; on: boolean | null; toggle(): void };

export function useLiveText(file: FileEntry | null): LiveTextState {
  const blocks = useLiveTextBlocks(file);
  const token = file === null ? null : tokenOf(file);
  const [selecting, setSelecting] = useState<string | null>(null);
  if (selecting !== null && selecting !== token) setSelecting(null);
  const on = blocks.length > 0 && token !== null ? selecting === token : null;
  return { blocks, on, toggle: () => setSelecting(on === false ? token : null) };
}

export const selectedLiveText = (): boolean => {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed && selection.anchorNode?.parentElement?.closest(".live-text") != null;
};
