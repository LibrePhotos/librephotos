import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

export const useFetchPhotosNotInAlbumPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.notInAlbum(page, "all"),
    queryFn: () => endpoints.fetchPhotosNotInAlbum(apiClient, page),
  }));
