import { endpoints, type UploadOptions } from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { clientFor, type UploadSession } from "../sessionClient";

const upload = ({ session, ...options }: UploadOptions & UploadSession) =>
  endpoints.uploadChunk(clientFor({ session }), options);

export const useUploadMutation = () =>
  useMutation({
    mutationFn: upload,
    // Don't invalidate queries on every chunk upload
    // Invalidation will happen when the entire file upload is complete
  });
