import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

export const useFetchPhotosWithoutLocationPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.withoutLocation(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutLocation(apiClient, page),
  }));
