import { endpoints, photoKeys, type PhotoShare, type PhotoShareAction } from "@librephotos/api-client";
import { useMutation, useQuery } from "@tanstack/react-query";
import i18n from "../../../i18n";
import { notification } from "../../../service/notifications";
import { apiClient, ApiError, queryClient } from "../../api";
import { LinkClosedError, LinkWriteDroppedError, linkWrites } from "../../linkWrites";

type ShareRequest = { photoId: string; action: PhotoShareAction; expiresAt?: string | null };

async function hasLink(photoId: string): Promise<boolean> {
  const links = await endpoints.fetchPhotoShareLinks(apiClient);
  return links.some(link => link.photo_id === photoId || link.image_hash === photoId);
}

function writeShare({ photoId, action, expiresAt }: ShareRequest): Promise<PhotoShare> {
  const line = `photo:${photoId}`;
  const send = () => endpoints.setPhotoShareLink(apiClient, photoId, action, expiresAt);
  if (action === "disable") return linkWrites.close(line, send);
  if (action === "enable" && expiresAt === undefined) return linkWrites.open(line, send);
  return linkWrites.change(line, () => hasLink(photoId), send);
}

/** Create, rotate or revoke the public link for one photo (issue #2028).
 *
 * Failures are reported here, once, so callers can use `mutate` without
 * handling the rejection themselves.
 */
export const usePhotoShareMutation = () =>
  useMutation({
    mutationFn: writeShare,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: photoKeys.shares() });
    },
    onError: error => {
      if (error instanceof LinkWriteDroppedError) return;
      if (error instanceof LinkClosedError) {
        void queryClient.invalidateQueries({ queryKey: photoKeys.shares() });
        notification.error(i18n.t("sharing.linkRevokedElsewhere"), { title: i18n.t("sharing.photoLink") });
        return;
      }
      notification.error(i18n.t("sharing.photoLinkFailed"), { title: i18n.t("sharing.photoLink") });
    },
  });

/** The current user's active photo share links, newest first. */
export const useFetchPhotoSharesQuery = (enabled = true) =>
  useQuery({
    queryKey: photoKeys.shares(),
    enabled,
    queryFn: () => endpoints.fetchPhotoShareLinks(apiClient),
  });

/** A photo shared by link, or `null` when the link is unknown or revoked. */
export const useFetchSharedPhotoQuery = (slug: string) =>
  useQuery({
    queryKey: photoKeys.sharedBySlug(slug),
    retry: false,
    queryFn: async () => {
      // Through the client, like the public album page: a visitor has no session
      // (a 401 on a public page logs nobody out), and a 404 is an answer
      // (unknown or revoked link), not an error.
      try {
        return await endpoints.fetchSharedPhoto(apiClient, slug);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
