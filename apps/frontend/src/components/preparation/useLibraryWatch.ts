import type { LibraryPreparation } from "@librephotos/api-client";
import { useLibraryPreparationQuery } from "../../api_client/jobs/hooks";

export type LibraryWatch = NonNullable<LibraryPreparation["watch"]>;

export function useLibraryWatch(): LibraryWatch | undefined {
  const { data } = useLibraryPreparationQuery({ watch: false });
  return data?.watch?.on ? data.watch : undefined;
}
