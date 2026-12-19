import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import * as endpoints from "../endpoints";
import { pollWhile } from "../polling";
import { movieExportIsActive, Photoset } from "../schemas";
import type {
  IncompleteDatePhotosGroup,
  JobsResponse,
  MetadataValueField,
  Movie,
  MovieCreate,
  MovieDuplicate,
  MovieExportStart,
  MovieListResponse,
  PhotoBookCreate,
  PhotoBookDuplicate,
  PhotoTrim,
  PhotoTrimUpdate,
  PigPhoto,
  SearchSort,
  WorkerAvailabilityResponse,
} from "../schemas";
import type { ApiClient } from "../transport/types";
import { useApiClient } from "./context";
import {
  albumKeys,
  faceKeys,
  jobKeys,
  movieKeys,
  NO_TIMELINE_FILTER,
  photoBookKeys,
  photoGridKeys,
  photoKeys,
  searchKeys,
  settingsKeys,
  tagKeys,
  userKeys,
  type DateAlbumsListKey,
} from "./queryKeys";

export { ApiClientProvider, useApiClient } from "./context";
export * from "./queryKeys";

/** Whether a query has the id it loads: an id that is not missing or empty. */
function hasId(id: string | number | undefined): id is string | number {
  return id !== undefined && id !== "";
}

// A query below is only enabled with the id it loads, so its queryFn throws without one (it then
// only runs when a caller refetches a disabled query).
function missing(what: string): Error {
  return new Error(`No ${what} to load`);
}

/* ---- auth -------------------------------------------------------------- */

export function useLogoutMutation(options?: {
  getRefreshToken: () => Promise<string | null> | string | null;
  onSuccess?: () => void;
}) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const refresh = options ? await options.getRefreshToken() : null;
      if (refresh) await endpoints.logout(client, refresh);
    },
    onSuccess: () => {
      queryClient.clear();
      options?.onSuccess?.();
    },
  });
}

/* ---- user -------------------------------------------------------------- */

export function useUserSelfDetailsQuery(userId: string | number | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: userKeys.selfDetail(userId ?? ""),
    queryFn: () => {
      if (!hasId(userId)) throw missing("user");
      return endpoints.fetchUserSelfDetails(client, userId);
    },
    enabled: hasId(userId),
  });
}

export function useUserListQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: userKeys.list(),
    queryFn: () => endpoints.fetchUserList(client),
  });
}

/* ---- timeline (days) --------------------------------------------------- */

/** A photoset's list key without the web's person, user, folder, media and timeline filters. */
function unfilteredDateAlbums(photoset: Photoset): DateAlbumsListKey {
  return [photoset, undefined, undefined, undefined, "all", NO_TIMELINE_FILTER];
}

export function useDateAlbumsQuery(photoset: Photoset = Photoset.TIMESTAMP) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.dateAlbumListRaw(photoset),
    queryFn: () => endpoints.fetchDays(client, endpoints.photosetToFilter(photoset)),
  });
}

/** The photos of a day after `after` (null: its first page), as `fetchDayPhotos` reads them. */
export function useDayPhotosQuery(
  photoset: Photoset,
  dayId: number,
  after: string | null,
  options?: { enabled?: boolean }
) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.dayPhotos(unfilteredDateAlbums(photoset), dayId, after),
    queryFn: () => endpoints.fetchDayPhotos(client, dayId, after, endpoints.photosetToFilter(photoset)),
    enabled: options?.enabled ?? true,
  });
}

/* ---- photos ------------------------------------------------------------ */

export function useRecentlyAddedPhotosQuery() {
  const client = useApiClient();
  return useQuery({
    // The web's unfiltered view: the same answer under the same key.
    queryKey: photoGridKeys.recentlyAddedView("all"),
    queryFn: () => endpoints.fetchRecentlyAddedPhotos(client),
  });
}

export function usePhotoDetailsQuery(imageHash: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoKeys.detail(imageHash ?? ""),
    queryFn: () => {
      if (!imageHash) throw missing("photo");
      return endpoints.fetchPhotoDetails(client, imageHash);
    },
    enabled: !!imageHash,
  });
}

export const photoTrimRefetchInterval = pollWhile<PhotoTrim>(trim => trim.rendition === "pending", false);

export function usePhotoTrimQuery(photoId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoKeys.trim(photoId ?? ""),
    queryFn: () => {
      if (!photoId) throw missing("video");
      return endpoints.fetchPhotoTrim(client, photoId);
    },
    enabled: !!photoId,
    staleTime: 0,
    refetchInterval: photoTrimRefetchInterval,
  });
}

export type SavePhotoTrimRequest = Readonly<{ photoId: string; trim: PhotoTrimUpdate }>;

function refreshTrimmedVideo(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: photoKeys.details() }),
    queryClient.invalidateQueries({ queryKey: photoGridKeys.all }),
  ]);
}

export function useSavePhotoTrimMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ photoId, trim }: SavePhotoTrimRequest) => endpoints.savePhotoTrim(client, photoId, trim),
    onSuccess: (saved: PhotoTrim, { photoId }) => {
      queryClient.setQueryData(photoKeys.trim(photoId), saved);
      void refreshTrimmedVideo(queryClient);
    },
  });
}

export function useDeletePhotoTrimMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (photoId: string) => endpoints.deletePhotoTrim(client, photoId),
    onSuccess: (_: void, photoId) => {
      void queryClient.invalidateQueries({ queryKey: photoKeys.trim(photoId) });
      void refreshTrimmedVideo(queryClient);
    },
  });
}

/* ---- albums ------------------------------------------------------------ */

export function useUserAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: albumKeys.userAlbums(), queryFn: () => endpoints.fetchUserAlbumsList(client) });
}

export function useAutoAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: albumKeys.autoAlbums(), queryFn: () => endpoints.fetchAutoAlbumsList(client) });
}

export function useThingAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: albumKeys.thingsAlbums(), queryFn: () => endpoints.fetchThingAlbumsList(client) });
}

export function usePlaceAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: albumKeys.placesAlbums(), queryFn: () => endpoints.fetchPlaceAlbumsList(client) });
}

export function useTagAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: tagKeys.list(), queryFn: () => endpoints.fetchTagAlbumsList(client) });
}

export function useThingAlbumQuery(id: string | number | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.thingsAlbum(String(id ?? ""), "all"),
    queryFn: () => {
      if (!hasId(id)) throw missing("thing album");
      return endpoints.fetchThingAlbum(client, id);
    },
    enabled: hasId(id),
  });
}

export function usePlaceAlbumQuery(id: string | number | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.placeAlbum(String(id ?? ""), "all"),
    queryFn: () => {
      if (!hasId(id)) throw missing("place album");
      return endpoints.fetchPlaceAlbum(client, id);
    },
    enabled: hasId(id),
  });
}

export function useTagAlbumQuery(id: string | number | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.tagAlbumView(String(id ?? ""), "all"),
    queryFn: () => {
      if (!hasId(id)) throw missing("tag album");
      return endpoints.fetchTagAlbum(client, id);
    },
    enabled: hasId(id),
  });
}

export function usePhotosWithoutTimestampQuery(page: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.withoutTimestamp(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutTimestamp(client, page),
  });
}

export function usePhotosWithoutLocationQuery(page: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.withoutLocation(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutLocation(client, page),
  });
}

/* ---- persons ----------------------------------------------------------- */

export function usePeopleAlbumsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: albumKeys.peopleAlbumsRaw(), queryFn: () => endpoints.fetchPeopleAlbums(client) });
}

/** One person (ApiError 404 for an unknown id or another user's person). */
export function usePersonQuery(id: number | undefined, options: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.personRaw(id ?? 0),
    queryFn: () => {
      if (!hasId(id)) throw missing("person");
      return endpoints.fetchPerson(client, id);
    },
    enabled: hasId(id) && (options.enabled ?? true),
  });
}

/* ---- folders ----------------------------------------------------------- */

/** Every subfolder of a folder, with its own and its parent's path; without `path`, of the scan directory. */
export function useFolderSubfoldersQuery(path: string | undefined, options: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.folder(path),
    queryFn: () => endpoints.fetchAllFolderSubfolders(client, { path }),
    enabled: options.enabled ?? true,
  });
}

/* ---- date-album photos, a chunk at a time ------------------------------ */

/** Where a chunk of a date-album list's photos starts: the list read with the first chunk, and the cursor in it. */
export type DateAlbumChunkParam = { groups: IncompleteDatePhotosGroup[]; cursor: endpoints.DateAlbumCursor } | null;

/** One chunk: the whole list of day groups (for counts) and this chunk's photos. */
export type DateAlbumChunkPage = {
  groups: IncompleteDatePhotosGroup[];
  photos: PigPhoto[];
  next: endpoints.DateAlbumCursor | null;
};

/**
 * The photos of a filtered date-album list (a person's, a folder's) as an infinite query, about one
 * day page of photos per chunk. The first chunk reads the list itself, so a refresh starts from the
 * server's current days; each later chunk carries the list it continues.
 */
export function dateAlbumPhotoChunksQueryOptions(
  client: ApiClient,
  photoset: Photoset,
  filter: endpoints.DateAlbumFilter,
  options: { enabled?: boolean } = {}
) {
  return infiniteQueryOptions({
    queryKey: photoGridKeys.dateAlbumPhotoChunks(photoset, filter),
    initialPageParam: null as DateAlbumChunkParam,
    queryFn: async ({ pageParam }): Promise<DateAlbumChunkPage> => {
      const groups = pageParam ? pageParam.groups : await endpoints.fetchDays(client, filter);
      const cursor = pageParam ? pageParam.cursor : { group: 0, after: null };
      const chunk = await endpoints.fetchDateAlbumPhotosChunk(client, groups, cursor, filter);
      return { groups, photos: chunk.photos, next: chunk.next };
    },
    getNextPageParam: (last): DateAlbumChunkParam | undefined =>
      last.next ? { groups: last.groups, cursor: last.next } : undefined,
    enabled: options.enabled ?? true,
  });
}

export function useDateAlbumPhotoChunksQuery(
  photoset: Photoset,
  filter: endpoints.DateAlbumFilter,
  options: { enabled?: boolean } = {}
) {
  const client = useApiClient();
  return useInfiniteQuery(dateAlbumPhotoChunksQueryOptions(client, photoset, filter, options));
}

/* ---- search ------------------------------------------------------------ */

export function searchPhotosQueryOptions(
  client: ApiClient,
  searchTerm: string,
  semantic = false,
  filters: endpoints.SearchFilters = {},
  sort?: SearchSort,
  language?: string
) {
  const filtered = Object.values(filters).some(value => value !== undefined);
  const keySort = endpoints.isDefaultSearchSort(sort, semantic) ? undefined : sort;
  return queryOptions({
    queryKey: filtered
      ? photoGridKeys.filteredSearch(searchTerm, "all", semantic ? "semantic" : "grouped", filters, keySort, language)
      : photoGridKeys.search(searchTerm, "all", semantic ? "semantic" : "grouped", keySort, language),
    queryFn: () => endpoints.searchPhotos(client, searchTerm, semantic, filters, keySort, language),
    enabled: searchTerm.length > 0 || filtered,
  });
}

export function useSearchPhotosQuery(
  searchTerm: string,
  semantic = false,
  filters: endpoints.SearchFilters = {},
  sort?: SearchSort,
  language?: string
) {
  const client = useApiClient();
  return useQuery(searchPhotosQueryOptions(client, searchTerm, semantic, filters, sort, language));
}

/** The suggestions of one search filter: my cameras, makers or lenses, most photos first. */
export function metadataValuesQueryOptions(client: ApiClient, field: MetadataValueField) {
  return queryOptions({
    queryKey: searchKeys.metadataValues(field),
    queryFn: () => endpoints.fetchMetadataValues(client, field),
  });
}

export function useMetadataValuesQuery(field: MetadataValueField) {
  const client = useApiClient();
  return useQuery(metadataValuesQueryOptions(client, field));
}

/* ---- settings / jobs --------------------------------------------------- */

export function useSiteSettingsQuery() {
  const client = useApiClient();
  return useQuery({ queryKey: settingsKeys.site(), queryFn: () => endpoints.fetchSiteSettings(client) });
}

/** The job list's cadence: active only while a job on the page is unfinished; idle otherwise, so a job that starts elsewhere is still picked up. */
export const jobListRefetchInterval = pollWhile<JobsResponse>(page => page.results.some(job => !job.finished));

/**
 * The job list. It polls at the active cadence only while a job on the page is unfinished. Pass
 * `enabled: false` to stop it (offline).
 */
export function jobsQueryOptions(
  client: ApiClient,
  options: { page?: number; pageSize?: number; enabled?: boolean } = {}
) {
  const page = options.page ?? 1;
  const pageSize = options.pageSize ?? 20;
  return queryOptions({
    queryKey: jobKeys.list({ page, pageSize }),
    queryFn: () => endpoints.fetchJobs(client, page, pageSize),
    refetchInterval: jobListRefetchInterval,
    enabled: options.enabled ?? true,
  });
}

export function useJobsQuery(options?: { page?: number; pageSize?: number; enabled?: boolean }) {
  const client = useApiClient();
  return useQuery(jobsQueryOptions(client, options));
}

/** The worker's cadence: active while the worker is busy, idle otherwise. */
export const workerRefetchInterval = pollWhile<WorkerAvailabilityResponse>(worker => !worker.queue_can_accept_job);

/**
 * The worker's availability. It polls on `workerRefetchInterval`. Pass `enabled: false` to stop it
 * (offline).
 */
export function workerAvailabilityQueryOptions(client: ApiClient, options: { enabled?: boolean } = {}) {
  return queryOptions({
    queryKey: jobKeys.worker(),
    queryFn: () => endpoints.fetchWorkerAvailability(client),
    refetchInterval: workerRefetchInterval,
    enabled: options.enabled ?? true,
  });
}

export function useWorkerAvailabilityQuery(options?: { enabled?: boolean }) {
  const client = useApiClient();
  return useQuery(workerAvailabilityQueryOptions(client, options));
}

/* ---- sharing ----------------------------------------------------------- */

export function useSharedPhotosByMeQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.sharedByMeRaw(),
    queryFn: () => endpoints.fetchSharedPhotosByMe(client),
    enabled,
  });
}

export function useSharedPhotosWithMeQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.sharedWithMeRaw(),
    queryFn: () => endpoints.fetchSharedPhotosWithMe(client),
    enabled,
  });
}

export function useSharedAlbumsByMeQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.sharedByMeRaw(),
    queryFn: () => endpoints.fetchSharedAlbumsByMe(client),
    enabled,
  });
}

export function useSharedAlbumsWithMeQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: albumKeys.sharedWithMeRaw(),
    queryFn: () => endpoints.fetchSharedAlbumsWithMe(client),
    enabled,
  });
}

/* ---- faces ------------------------------------------------------------- */

export function useFacesQuery(params: { person?: number; inferred?: boolean; page?: number } = {}, enabled = true) {
  const client = useApiClient();
  // Only the values in the key go to the request (fetchFaces has the same defaults).
  const { person = 0, inferred = false, page = 1 } = params;
  return useQuery({
    queryKey: faceKeys.personFacePageRaw({ person, inferred, page }),
    queryFn: () => endpoints.fetchFaces(client, { person, inferred, page }),
    enabled,
  });
}

export function useIncompleteFacesQuery(inferred = false, enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: faceKeys.incompleteListRaw(inferred),
    queryFn: () => endpoints.fetchIncompleteFaces(client, { inferred }),
    enabled,
  });
}

export const movieListRefetchInterval = pollWhile<MovieListResponse>(
  movies => movies.some(movie => movieExportIsActive(movie.export)),
  false
);

export const movieRefetchInterval = pollWhile<Movie>(movie => movieExportIsActive(movie.export), false);

export function useMoviesQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: movieKeys.list(),
    queryFn: () => endpoints.fetchMovies(client),
    refetchInterval: movieListRefetchInterval,
    enabled,
  });
}

export function useMovieQuery(movieId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: movieKeys.detail(movieId ?? ""),
    queryFn: () => {
      if (!hasId(movieId)) throw missing("movie");
      return endpoints.fetchMovie(client, movieId);
    },
    refetchInterval: movieRefetchInterval,
    enabled: hasId(movieId),
  });
}

export function useMovieMediaQuery(photoIds: readonly string[]) {
  const client = useApiClient();
  return useQuery({
    queryKey: movieKeys.media(photoIds),
    queryFn: () => endpoints.fetchMovieMedia(client, photoIds),
    enabled: photoIds.length > 0,
  });
}

export function useCreateMovieMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (movie: MovieCreate) => endpoints.createMovie(client, movie),
    onSuccess: movie => {
      queryClient.setQueryData(movieKeys.detail(movie.id), movie);
      void queryClient.invalidateQueries({ queryKey: movieKeys.list() });
    },
  });
}

export function useDuplicateMovieMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ movieId, title }: { movieId: string } & MovieDuplicate) =>
      endpoints.duplicateMovie(client, movieId, title === undefined ? {} : { title }),
    onSuccess: movie => {
      queryClient.setQueryData(movieKeys.detail(movie.id), movie);
      void queryClient.invalidateQueries({ queryKey: movieKeys.list() });
    },
  });
}

export function useDeleteMovieMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (movieId: string) => endpoints.deleteMovie(client, movieId),
    onSuccess: (_answer, movieId) => {
      queryClient.removeQueries({ queryKey: movieKeys.detail(movieId) });
      void queryClient.invalidateQueries({ queryKey: movieKeys.list() });
    },
  });
}

export function usePhotoBooksQuery(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoBookKeys.list(),
    queryFn: () => endpoints.fetchPhotoBooks(client),
    enabled,
  });
}

export function usePhotoBookQuery(bookId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoBookKeys.detail(bookId ?? ""),
    queryFn: () => {
      if (!hasId(bookId)) throw missing("photo book");
      return endpoints.fetchPhotoBook(client, bookId);
    },
    enabled: hasId(bookId),
  });
}

export function useCreatePhotoBookMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (book: PhotoBookCreate) => endpoints.createPhotoBook(client, book),
    onSuccess: book => {
      queryClient.setQueryData(photoBookKeys.detail(book.id), book);
      void queryClient.invalidateQueries({ queryKey: photoBookKeys.list() });
    },
  });
}

export function useDuplicatePhotoBookMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookId, title }: { bookId: string } & PhotoBookDuplicate) =>
      endpoints.duplicatePhotoBook(client, bookId, title === undefined ? {} : { title }),
    onSuccess: book => {
      queryClient.setQueryData(photoBookKeys.detail(book.id), book);
      void queryClient.invalidateQueries({ queryKey: photoBookKeys.list() });
    },
  });
}

export function useDeletePhotoBookMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookId: string) => endpoints.deletePhotoBook(client, bookId),
    onSuccess: (_answer, bookId) => {
      queryClient.removeQueries({ queryKey: photoBookKeys.detail(bookId) });
      void queryClient.invalidateQueries({ queryKey: photoBookKeys.list() });
    },
  });
}

export function useUploadMovieMusicMutation(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, name }: { file: Blob; name: string }) =>
      endpoints.uploadMovieMusic(client, movieId, file, name),
    onSuccess: movie => {
      queryClient.setQueryData(movieKeys.detail(movie.id), movie);
    },
  });
}

export function useDeleteMovieMusicMutation(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => endpoints.deleteMovieMusic(client, movieId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: movieKeys.detail(movieId) }),
  });
}

export function useStartMovieExportMutation(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (start: MovieExportStart) => endpoints.startMovieExport(client, movieId, start),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: movieKeys.detail(movieId) }),
        queryClient.invalidateQueries({ queryKey: movieKeys.list() }),
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
      ]),
  });
}

export function useCancelMovieExportMutation(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => endpoints.cancelMovieExport(client, movieId),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: movieKeys.detail(movieId) }),
        queryClient.invalidateQueries({ queryKey: movieKeys.list() }),
      ]),
  });
}
