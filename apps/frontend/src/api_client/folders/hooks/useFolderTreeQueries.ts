import { endpoints, folderKeys, POLL_DRIVES_MS, type DirTree } from "@librephotos/api-client";
import { keepPreviousData, queryOptions, useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { apiClient, ApiError } from "../../api";

export type FolderListing = Readonly<{ path: string }> &
  (Readonly<{ status: "loaded"; children: DirTree[] }> | Readonly<{ status: "failed"; code: string | null }>);

const listsPlaces = (tops: DirTree[] | undefined) =>
  !!tops?.some(top => top.kind !== undefined && top.kind !== "folder");

const pathsOf = (tops: DirTree[]) => tops.map(top => top.absolute_path).join("\n");

async function readFolder(path: string): Promise<FolderListing> {
  try {
    const [folder] = await endpoints.fetchDirTree(apiClient, path);
    return { path, status: "loaded", children: folder?.children ?? [] };
  } catch (error) {
    return { path, status: "failed", code: error instanceof ApiError ? error.serverCode : null };
  }
}

const byPath = (results: UseQueryResult<FolderListing>[]): Readonly<Record<string, FolderListing>> =>
  Object.fromEntries(results.flatMap(({ data }) => (data ? [[data.path, data]] : [])));

export const useTopFoldersQuery = () =>
  useQuery({
    queryKey: folderKeys.dirTree(""),
    queryFn: async ({ client }) => {
      const before = client.getQueryData<DirTree[]>(folderKeys.dirTree(""));
      const tops = await endpoints.fetchDirTree(apiClient, "");
      if (before && pathsOf(before) !== pathsOf(tops)) {
        void client.invalidateQueries({ queryKey: folderKeys.openedDirTrees });
      }
      return tops;
    },
    staleTime: 0,
    refetchInterval: query => (listsPlaces(query.state.data) ? POLL_DRIVES_MS : false),
  });

export const useTreeOpenedToQuery = (path: string) =>
  useQuery({
    queryKey: folderKeys.dirTreeOpenedTo(path),
    queryFn: () => endpoints.fetchDirTreeOpenedTo(apiClient, path),
    enabled: path !== "",
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

export const useFolderListings = (paths: readonly string[]) =>
  useQueries({
    queries: paths.map(path =>
      queryOptions({
        queryKey: folderKeys.folderListing(path),
        queryFn: () => readFolder(path),
        staleTime: 0,
        refetchInterval: query => (query.state.data?.status === "failed" ? POLL_DRIVES_MS : false),
      })
    ),
    combine: byPath,
  });
