import { useMediaQuery } from "@mantine/hooks";
import React from "react";
import { ChunkedUploadButton } from "../ChunkedUploadButton";
import { PhoneBackupButton } from "./PhoneBackupButton";

const PHONE_OR_TABLET = "(max-width: 47.99em), (hover: none) and (pointer: coarse)";

export function BackupEntry() {
  const onPhone = useMediaQuery(PHONE_OR_TABLET, false, { getInitialValueInEffect: false });
  return onPhone ? <ChunkedUploadButton /> : <PhoneBackupButton />;
}
