import { useState } from "react";
import { useScanPhotosMutation } from "../../api_client/jobs";
import { useCurrentUserSelfDetailsQuery, useUpdateUserScanDirectoryMutation } from "../../api_client/user/hooks";
import { reportUserSaveError } from "../../util/apiErrors";

export function usePhotoFolder(onReading: () => void) {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { mutate: saveFolder, isPending: isSavingFolder } = useUpdateUserScanDirectoryMutation({ reportsErrors: true });
  const { mutate: scan, isPending: isStartingScan } = useScanPhotosMutation({ announce: false });
  const [chosen, setChosen] = useState<string | null>(null);
  const [isValid, setIsValid] = useState(true);
  const folder = chosen ?? user?.scan_directory ?? "";

  const save = () => {
    if (!user || !folder || !isValid) return;
    saveFolder(
      { id: user.id, scan_directory: folder },
      { onSuccess: () => scan(undefined, { onSuccess: onReading }), onError: reportUserSaveError }
    );
  };

  return {
    folder,
    choose: setChosen,
    setIsValid,
    save,
    isBusy: isSavingFolder || isStartingScan,
    canSave: !!user && folder !== "" && isValid,
  };
}

export type PhotoFolder = ReturnType<typeof usePhotoFolder>;
