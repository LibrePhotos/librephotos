import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

// The pages asked for so far of the photos in none of my albums
export const useFetchPhotosNotInAlbumPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.notInAlbum(page, "all"),
    queryFn: () => endpoints.fetchPhotosNotInAlbum(apiClient, page),
  }));
