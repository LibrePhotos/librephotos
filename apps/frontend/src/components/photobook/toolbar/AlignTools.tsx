import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import {
  IconLayoutAlignBottom,
  IconLayoutAlignCenter,
  IconLayoutAlignLeft,
  IconLayoutAlignMiddle,
  IconLayoutAlignRight,
  IconLayoutAlignTop,
  IconLayoutDistributeHorizontal,
  IconLayoutDistributeVertical,
} from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { useBook } from "../editor/EditorContext";
import { alignItems, DISTRIBUTE_MIN, distributeItems, type AlignEdge, type DistributeAxis } from "./alignItems";
import { keepEscape } from "./keepEscape";
import classes from "./Toolbar.module.css";
import { ToolButton } from "./ToolButton";

const EDGES: ReadonlyArray<Readonly<{ edge: AlignEdge; icon: typeof IconLayoutAlignLeft; label: ParseKeys }>> = [
  { edge: "left", icon: IconLayoutAlignLeft, label: "photoBookEditor.toolbar.alignItemsLeft" },
  { edge: "centre", icon: IconLayoutAlignCenter, label: "photoBookEditor.toolbar.alignItemsCentre" },
  { edge: "right", icon: IconLayoutAlignRight, label: "photoBookEditor.toolbar.alignItemsRight" },
  { edge: "top", icon: IconLayoutAlignTop, label: "photoBookEditor.toolbar.alignItemsTop" },
  { edge: "middle", icon: IconLayoutAlignMiddle, label: "photoBookEditor.toolbar.alignItemsMiddle" },
  { edge: "bottom", icon: IconLayoutAlignBottom, label: "photoBookEditor.toolbar.alignItemsBottom" },
];

const AXES: ReadonlyArray<
  Readonly<{ axis: DistributeAxis; icon: typeof IconLayoutDistributeHorizontal; label: ParseKeys }>
> = [
  { axis: "horizontal", icon: IconLayoutDistributeHorizontal, label: "photoBookEditor.toolbar.distributeHorizontal" },
  { axis: "vertical", icon: IconLayoutDistributeVertical, label: "photoBookEditor.toolbar.distributeVertical" },
];

function useArrange(ids: readonly string[]) {
  const editor = useBook();
  return {
    align: (edge: AlignEdge) => editor.commands.change(document => alignItems(document, ids, edge)),
    distribute: (axis: DistributeAxis) => editor.commands.change(document => distributeItems(document, ids, axis)),
  };
}

export function AlignTools({ ids }: Readonly<{ ids: readonly string[] }>) {
  const { t } = useTranslation();
  const arrange = useArrange(ids);
  const few = ids.length < DISTRIBUTE_MIN ? t("photoBookEditor.toolbar.distributeFew") : null;
  return (
    <>
      {EDGES.map(entry => {
        const EdgeIcon = entry.icon;
        return (
          <ToolButton
            key={entry.edge}
            label={t(entry.label)}
            icon={<EdgeIcon size={18} />}
            iconOnly
            onClick={() => arrange.align(entry.edge)}
          />
        );
      })}
      <span className={classes.separator} />
      {AXES.map(entry => {
        const AxisIcon = entry.icon;
        return (
          <ToolButton
            key={entry.axis}
            label={t(entry.label)}
            icon={<AxisIcon size={18} />}
            iconOnly
            reason={few}
            onClick={() => arrange.distribute(entry.axis)}
          />
        );
      })}
    </>
  );
}

export function AlignMenu({ ids }: Readonly<{ ids: readonly string[] }>) {
  const { t } = useTranslation();
  const arrange = useArrange(ids);
  const few = ids.length < DISTRIBUTE_MIN ? t("photoBookEditor.toolbar.distributeFew") : null;
  return (
    <Menu position="top" withinPortal>
      <Menu.Target>
        <Tooltip label={t("photoBookEditor.toolbar.align")}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="lg"
            className={classes.icon}
            aria-label={t("photoBookEditor.toolbar.align")}
          >
            <IconLayoutAlignLeft size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown className={classes.menu} onKeyDown={keepEscape}>
        {EDGES.map(entry => {
          const EdgeIcon = entry.icon;
          return (
            <Menu.Item key={entry.edge} leftSection={<EdgeIcon size={16} />} onClick={() => arrange.align(entry.edge)}>
              {t(entry.label)}
            </Menu.Item>
          );
        })}
        <Menu.Divider />
        {AXES.map(entry => {
          const AxisIcon = entry.icon;
          return (
            <DisabledReason key={entry.axis} reason={few}>
              <Menu.Item leftSection={<AxisIcon size={16} />} onClick={() => arrange.distribute(entry.axis)}>
                {t(entry.label)}
              </Menu.Item>
            </DisabledReason>
          );
        })}
      </Menu.Dropdown>
    </Menu>
  );
}
