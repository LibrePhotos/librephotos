import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { apiClient } from "../../api";
import { usePhotoPages } from "./usePhotoPages";

// The pages asked for so far of the photos without a timestamp
export const useFetchPhotosWithoutTimestampPages = (pages: readonly number[]) =>
  usePhotoPages(pages, page => ({
    queryKey: photoGridKeys.withoutTimestamp(page, "all"),
    queryFn: () => endpoints.fetchPhotosWithoutTimestamp(apiClient, page),
  }));
