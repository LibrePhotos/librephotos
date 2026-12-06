import { endpoints, photoGridKeys } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";

export const useTrashCountQuery = () =>
  useQuery({
    queryKey: photoGridKeys.trashCount(),
    queryFn: async () => (await endpoints.fetchTrashCount(apiClient)).count,
    staleTime: 0,
  });
