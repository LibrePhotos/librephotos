import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

export const useFetchPhotosWithoutTimestampPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.withoutTimestamp(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutTimestamp(apiClient, page),
  }));
