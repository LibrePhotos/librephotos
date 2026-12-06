import type { DirTree } from "@librephotos/api-client";
import { useTree } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useFolderListings,
  useTopFoldersQuery,
  useTreeOpenedToQuery,
  type FolderListing,
} from "../../api_client/folders/hooks";
import { folderLabel } from "./folderLabel";
import { areStartingPlaces, treeNodes, wayTo, withChildrenOf, withListings } from "./folderTree";

const TYPING_PAUSE_MS = 400;
const NOT_LOADED: DirTree[] = [];

const asOpen = (paths: readonly string[]) => Object.fromEntries(paths.map(path => [path, true]));

const codeOf = (listing: FolderListing | undefined) => (listing?.status === "failed" ? listing.code : null);

export function useFolderTree(value: string) {
  const { t } = useTranslation();
  const [clicked, setClicked] = useState(value);
  const [typed] = useDebouncedValue(value, TYPING_PAUSE_MS);
  const settled = value === clicked ? value : typed;
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});

  const { data: tops = NOT_LOADED, isError, refetch } = useTopFoldersQuery();
  const { data: openedTree = NOT_LOADED } = useTreeOpenedToQuery(settled);
  const opened = Object.keys(toggled).filter(path => toggled[path]);
  const asked = [...new Set(settled ? [settled, ...opened] : opened)];
  const listings = useFolderListings(asked);

  const folders = useMemo(() => withListings(withChildrenOf(tops, openedTree), listings), [tops, openedTree, listings]);
  const nodes = useMemo(() => treeNodes(folders, listings, folder => folderLabel(folder, t)), [folders, listings, t]);
  const way = (value && wayTo(folders, value)) || [];
  const chosen = way.at(-1);
  const setOpen = (path: string, open: boolean) => setToggled(prev => ({ ...prev, [path]: open }));
  const tree = useTree({
    selectedState: chosen === undefined ? [] : [chosen],
    expandedState: { ...asOpen(way), ...toggled },
    onNodeExpand: path => setOpen(path, true),
    onNodeCollapse: path => setOpen(path, false),
  });
  const listing = value !== "" && settled === value ? listings[value] : undefined;

  return {
    tree,
    nodes,
    tops,
    isError,
    refetch,
    chosen,
    startsAtPlaces: areStartingPlaces(tops),
    isLoading: (path: string) => asked.includes(path) && !listings[path],
    problemIn: (path: string) => codeOf(listings[path]),
    problemCode: codeOf(listing),
    chosenByClick: (path: string) => {
      const closes = path === chosen && tree.expandedState[path] === true;
      setToggled(prev => ({ ...asOpen(way), ...prev, [path]: !closes }));
      setClicked(path);
    },
  };
}
