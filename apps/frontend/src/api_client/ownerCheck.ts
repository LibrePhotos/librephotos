import type { OpenedWindow } from "@librephotos/api-client";
import { ApiError } from "./api";
import { reportSaveFailure } from "./mutationErrors";

export type OwnerCheckRefusal = Extract<OpenedWindow["answer"], "cancelled" | "unavailable" | "busy">;

const BY_CODE = new Map<string | null, OwnerCheckRefusal>([
  ["not_confirmed", "cancelled"],
  ["cannot_ask", "unavailable"],
  ["already_asking", "busy"],
]);

export function refusalOf(error: unknown): OwnerCheckRefusal | null {
  return error instanceof ApiError ? (BY_CODE.get(error.serverCode) ?? null) : null;
}

export function reportUnlessRefused(error: unknown): void {
  if (refusalOf(error) === null) reportSaveFailure(error);
}
