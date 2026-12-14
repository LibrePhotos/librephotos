import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

// The pages asked for so far of the photos without GPS coordinates
export const useFetchPhotosWithoutLocationPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.withoutLocation(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutLocation(apiClient, page),
  }));
