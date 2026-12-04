import type { DirTree } from "@librephotos/api-client";
import type { TreeNodeData } from "@mantine/core";
import type { FolderListing } from "../../api_client/folders/hooks";

export type FolderListings = Readonly<Record<string, FolderListing>>;

const WINDOWS_PATH = /^[A-Za-z]:/;

const comparable = (path: string) => {
  const spelled = WINDOWS_PATH.test(path) ? path.replaceAll("/", "\\").toLowerCase() : path;
  return spelled.replace(/(.)[\\/]+$/, "$1");
};

export const isSameFolder = (one: string, other: string) => comparable(one) === comparable(other);

export const areStartingPlaces = (tops: readonly DirTree[]) =>
  tops.some(top => top.kind !== undefined && top.kind !== "folder");

export function withChildrenOf(tops: readonly DirTree[], opened: readonly DirTree[]): DirTree[] {
  return tops.map(top => {
    const same = opened.find(folder => folder.absolute_path === top.absolute_path);
    return same && same.children.length > 0 ? { ...top, children: withChildrenOf(same.children, top.children) } : top;
  });
}

export function withListings(folders: readonly DirTree[], listings: FolderListings): DirTree[] {
  return folders.map(folder => {
    const listing = listings[folder.absolute_path];
    const children = listing?.status === "loaded" ? withChildrenOf(listing.children, folder.children) : folder.children;
    return { ...folder, children: withListings(children, listings) };
  });
}

export function wayTo(folders: readonly DirTree[], path: string): string[] | null {
  for (const folder of folders) {
    if (isSameFolder(folder.absolute_path, path)) return [folder.absolute_path];
    const below = wayTo(folder.children, path);
    if (below) return [folder.absolute_path, ...below];
  }
  return null;
}

export function treeNodes(
  folders: readonly DirTree[],
  listings: FolderListings,
  label: (folder: DirTree) => string
): TreeNodeData[] {
  return folders.map(folder => {
    const children = treeNodes(folder.children, listings, label);
    return {
      value: folder.absolute_path,
      label: label(folder),
      nodeProps: { kind: folder.kind },
      hasChildren: children.length > 0 || listings[folder.absolute_path]?.status !== "loaded",
      ...(children.length > 0 && { children }),
    };
  });
}
