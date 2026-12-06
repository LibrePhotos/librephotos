import { forUser, type ApiClient } from "@librephotos/api-client";
import { apiClient } from "../api";

export type UploadOwner = { owner: number | null };

export const clientFor = ({ owner }: UploadOwner): ApiClient =>
  owner === null ? apiClient : forUser(apiClient, owner);
