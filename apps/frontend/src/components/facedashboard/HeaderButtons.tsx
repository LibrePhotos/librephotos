import type { PersonGroup } from "@librephotos/api-client";
import { ActionIcon, Button, Group, Menu, Pill, Tooltip } from "@mantine/core";
import {
  IconChevronsDown as ChevronsDown,
  IconChevronsUp as ChevronsUp,
  IconDots as Dots,
  IconFaceId as FaceId,
  IconHelp as Help,
} from "@tabler/icons-react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useTrainFacesMutation } from "../../api_client/faces";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { toolbarLook } from "../common/toolbarLook";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { ConfidenceLegend } from "./ConfidenceLegend";
import { TILE_FACES } from "./faceGridRows";
import { FacesFilterPopover } from "./FacesFilterPopover";
import { FacesSortMenu } from "./FacesSortMenu";

type Props = Readonly<{
  selection: React.ReactNode;
  allCollapsed: boolean;
  toggleAllCollapsed: () => void;
  canCollapse: boolean;
  /** The user's groups of people, and the one the people are narrowed to (#1126). */
  personGroups: readonly PersonGroup[];
  groupId: number | undefined;
  /** The name of the one person the page shows (a person page's "Review faces"), if any. */
  personFilter?: string;
  showGuide: (() => void) | undefined;
}>;

const routeApi = getRouteApi("/_protected/faces");

/**
 * The right side of the faces toolbar. Nothing selected: Sort, Filter, Train faces and a ⋯ menu
 * with fold all and the dots' legend. Faces selected: the count (a click clears it) and what can be done with them (#2237),
 * so the selection's actions only show when they can be used.
 */
export function HeaderButtons({
  selection,
  allCollapsed,
  toggleAllCollapsed,
  canCollapse,
  personGroups,
  groupId,
  personFilter,
  showGuide,
}: Props) {
  const navigate = useNavigate();
  const trainFacesMutation = useTrainFacesMutation();
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  const search = routeApi.useSearch();
  const { tab: activeTab, method: analysisMethod, orderBy, minConfidence, personOrder } = search;
  const collapseLabel = allCollapsed ? t("facesdashboard.expandall") : t("facesdashboard.collapseall");

  const tools = (
    <Group gap={4} wrap="nowrap">
      {personFilter !== undefined && (
        <Pill
          size="lg"
          withRemoveButton
          onRemove={() => void navigate({ to: "/faces", search: { ...search, person: undefined } })}
          removeButtonProps={{ "aria-label": t("facesdashboard.showeveryone") }}
        >
          {personFilter || t("facesdashboard.oneperson")}
        </Pill>
      )}
      <FacesSortMenu
        orderBy={orderBy}
        personOrder={personOrder}
        onOrderBy={order => void navigate({ to: "/faces", search: { ...search, orderBy: order } })}
        onPersonOrder={order => void navigate({ to: "/faces", search: { ...search, personOrder: order } })}
        compact={compact}
      />
      <FacesFilterPopover
        tab={activeTab}
        method={analysisMethod}
        minConfidence={minConfidence}
        onMethod={method => void navigate({ to: "/faces", search: { ...search, method } })}
        onMinConfidence={value => void navigate({ to: "/faces", search: { ...search, minConfidence: value } })}
        personGroups={personGroups}
        groupId={groupId}
        onGroup={group => void navigate({ to: "/faces", search: { ...search, group } })}
        compact={compact}
      />
      {/* The page's one action: tonal, labelled where there is room */}
      <Tooltip label={t("facesdashboard.findmorehint", { tab: t("settings.inferred") })}>
        {compact && personFilter !== undefined ? (
          <ActionIcon
            variant="light"
            radius="xl"
            size={TOOLBAR_ACTION_SIZE}
            loading={trainFacesMutation.isPending}
            aria-label={t("facesdashboard.train")}
            onClick={() => trainFacesMutation.mutate()}
          >
            <FaceId size={ICON_SIZE.toolbar} />
          </ActionIcon>
        ) : (
          <Button
            variant="light"
            radius="xl"
            h={TOOLBAR_CONTROL_HEIGHT}
            leftSection={<FaceId size={ICON_SIZE.toolbar} />}
            loading={trainFacesMutation.isPending}
            aria-label={t("facesdashboard.train")}
            onClick={() => trainFacesMutation.mutate()}
          >
            {compact ? t("facesdashboard.trainshort") : t("facesdashboard.train")}
          </Button>
        )}
      </Tooltip>
      {/* The rarely used tools: fold every group, and what a faded suggestion means */}
      <Menu position="bottom-end" width={260}>
        <Menu.Target>
          <ActionIcon {...toolbarLook()} size={TOOLBAR_ACTION_SIZE} aria-label={t("moreactions")}>
            <Dots size={ICON_SIZE.toolbar} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <DisabledReason
            reason={!canCollapse && t("facesdashboard.nofoldablegroups", { number: TILE_FACES })}
            position="left"
          >
            <Menu.Item
              leftSection={allCollapsed ? <ChevronsDown size={ICON_SIZE.menu} /> : <ChevronsUp size={ICON_SIZE.menu} />}
              onClick={toggleAllCollapsed}
            >
              {collapseLabel}
            </Menu.Item>
          </DisabledReason>
          {showGuide && (
            <Menu.Item leftSection={<Help size={ICON_SIZE.menu} />} onClick={showGuide}>
              {t("facesdashboard.guide.title")}
            </Menu.Item>
          )}
          {/* How sure a suggestion is only means something for a suggestion */}
          {activeTab === "inferred" && (
            <>
              <Menu.Divider />
              <ConfidenceLegend />
            </>
          )}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );

  return selection ?? tools;
}
