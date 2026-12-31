import type { LibraryShareSwitches } from "@librephotos/api-client";
import { Group } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ShareChip } from "../sharing/ShareChip";
import { LIBRARY_SWITCHES } from "./libraryShareFields";

/**
 * A share's contract in one line (#2731): green for what is shared, grey for what is not, each
 * with its icon and words ("No location"), never colour alone.
 */
export function LibraryShareChips({ switches }: Readonly<{ switches: LibraryShareSwitches }>) {
  const { t } = useTranslation();
  return (
    <Group gap={4}>
      <ShareChip shared icon={<IconCalendar size={12} aria-hidden />}>
        {t("librarySharing.chipDates")}
      </ShareChip>
      {LIBRARY_SWITCHES.map(({ field, icon: Icon, chipOn, chipOff }) => (
        <ShareChip key={field} shared={switches[field]} icon={<Icon size={12} aria-hidden />}>
          {t(switches[field] ? chipOn : chipOff)}
        </ShareChip>
      ))}
    </Group>
  );
}
