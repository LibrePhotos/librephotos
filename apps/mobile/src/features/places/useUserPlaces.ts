import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  albumKeys,
  ApiError,
  endpoints,
  photoGridKeys,
  useApiClient,
  type UserPlace,
  type UserPlaceCircle,
  type UserPlaceFields,
} from "@librephotos/api-client";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useToastStore } from "@/stores/toasts";

export const RADIUS_STEPS = [25, 50, 100, 150, 250, 500, 1000, 2000] as const;
export const NEW_PLACE_RADIUS_M = 150;

export function useUserPlaces() {
  const client = useApiClient();
  const isOnline = useOnlineStatus();
  return useQuery({
    queryKey: albumKeys.userPlaces(),
    queryFn: () => endpoints.fetchUserPlaces(client),
    enabled: isOnline,
  });
}

export function useUserPlacePhotos(placeId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: photoGridKeys.userPlace(placeId, "all"),
    queryFn: () => endpoints.fetchUserPlacePhotos(client, placeId),
  });
}

export function useUserPlacePreview(circle: UserPlaceCircle | null) {
  const client = useApiClient();
  const isOnline = useOnlineStatus();
  return useQuery({
    queryKey: albumKeys.userPlacePreview(circle ?? { lat: 0, lon: 0, radiusM: 0 }),
    queryFn: () => (circle ? endpoints.fetchUserPlacePreview(client, circle) : Promise.resolve(null)),
    enabled: isOnline && circle !== null,
  });
}

export function saveErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.serverMessage ? error.serverMessage : fallback;
}

export function useUserPlaceMutations() {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  const refresh = (placeId?: number) => {
    void queryClient.invalidateQueries({ queryKey: albumKeys.userPlaces() });
    if (placeId !== undefined) void queryClient.invalidateQueries({ queryKey: photoGridKeys.userPlace(placeId, "all") });
  };

  const create = useMutation({
    mutationFn: (fields: UserPlaceFields) => endpoints.createUserPlace(client, fields),
    onSuccess: (place: UserPlace) => {
      pushToast({ level: "info", message: t("places.created", { name: place.name }) });
      refresh();
    },
  });

  const rename = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => endpoints.updateUserPlace(client, id, { name }),
    onSuccess: (place: UserPlace) => {
      pushToast({ level: "info", message: t("places.renamed") });
      refresh(place.id);
    },
    onError: (error) => pushToast({ level: "error", message: saveErrorMessage(error, t("places.renameFailed")) }),
  });

  const remove = useMutation({
    mutationFn: (id: number) => endpoints.deleteUserPlace(client, id),
    onSuccess: () => {
      pushToast({ level: "info", message: t("places.deleted") });
      refresh();
    },
    onError: () => pushToast({ level: "error", message: t("places.deleteFailed") }),
  });

  return { create, rename, remove };
}
