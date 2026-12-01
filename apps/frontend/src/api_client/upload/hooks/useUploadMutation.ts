import { endpoints, type UploadOptions } from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { clientFor, type UploadOwner } from "../ownerClient";

const upload = ({ owner, ...options }: UploadOptions & UploadOwner) =>
  endpoints.uploadChunk(clientFor({ owner }), options);

export const useUploadMutation = () =>
  useMutation({
    mutationFn: upload,
    // Don't invalidate queries on every chunk upload
    // Invalidation will happen when the entire file upload is complete
  });
