import { useEffect } from "react";
import { useDb, useReactiveQuery } from "@/db/provider";
import { useMutations } from "@/mutations";
import { fileSharedUploads, filingSignal } from "./albumFiling";

export function SharedUploadFiler() {
  const db = useDb();
  const mutations = useMutations();
  const { data: signal } = useReactiveQuery(["shared-upload-filing"], filingSignal, "", {
    tables: ["app_meta", "upload_queue", "remote_photo"],
  });

  useEffect(() => {
    if (signal === "") return;
    void fileSharedUploads(db, mutations).catch(() => undefined);
  }, [db, mutations, signal]);

  return null;
}
