import { Tooltip } from "@mantine/core";
import type { FloatingPosition } from "@mantine/core";
import { getRouteApi } from "@tanstack/react-router";
import { t } from "i18next";
import { DateTime } from "luxon";
import React from "react";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { parsePhotoTimestamp } from "../../util/dateUtils";
import { formatPercent } from "../../util/formatCount";
import type { FacesTab } from "./facesTab";
import classes from "./FaceTooltip.module.css";

type Props = Readonly<{
  tooltipOpened?: boolean;
  probability: number | null;
  timestamp?: string | null;
  children?: React.ReactNode;
  tab?: FacesTab;
  position?: FloatingPosition;
}>;

const routeApi = getRouteApi("/_protected/faces");
const tooltipClassNames = { tooltip: classes.tooltip };

export function faceTooltipLabel(
  tab: FacesTab | undefined,
  probability: number | null,
  timestamp: string | null | undefined,
  locale: string
): string {
  const confidencePercentageLabel =
    tab === "inferred" && probability !== null
      ? t("settings.confidencepercent", { percent: formatPercent(probability, locale) })
      : null;
  const photoTime = timestamp ? parsePhotoTimestamp(timestamp) : null;
  const dateLabel = photoTime?.isValid ? photoTime.toLocaleString(DateTime.DATE_MED) : null;
  return [confidencePercentageLabel, dateLabel].filter(part => part !== null).join(" · ");
}

export function FaceTooltip({ tooltipOpened, probability, timestamp, tab, position = "top", children = null }: Props) {
  const locale = useFormatLocale();
  let activeTab: FacesTab | undefined;
  try {
    // Try to get the tab from the route if we're in the faces dashboard
    const { tab: routeTab } = routeApi.useSearch();
    activeTab = routeTab;
  } catch {
    // If we're not in the faces dashboard, use the provided tab or undefined
    activeTab = tab;
  }

  const label = faceTooltipLabel(activeTab, probability, timestamp, locale);

  return (
    <Tooltip
      opened={tooltipOpened === undefined ? undefined : tooltipOpened && label !== ""}
      disabled={label === ""}
      label={label}
      position={position}
      offset={8}
      classNames={tooltipClassNames}
    >
      {children}
    </Tooltip>
  );
}
