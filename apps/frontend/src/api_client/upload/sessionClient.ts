import { forSession, type ApiClient } from "@librephotos/api-client";
import { apiClient } from "../api";

export type UploadSession = { session: string | null };

export const clientFor = ({ session }: UploadSession): ApiClient =>
  session === null ? apiClient : forSession(apiClient, session);
