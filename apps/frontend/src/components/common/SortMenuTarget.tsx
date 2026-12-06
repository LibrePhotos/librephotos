import { ActionIcon, Button, Indicator, Menu, Tooltip } from "@mantine/core";
import { IconArrowsSort as ArrowsSort, IconChevronDown as ChevronDown } from "@tabler/icons-react";
import React from "react";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { toolbarLook } from "./toolbarLook";
import { useCompactToolbar } from "./useCompactToolbar";

type Props = Readonly<{
  name: string;
  label: string;
  active: boolean;
}>;

export function SortMenuTarget({ name, label, active }: Props) {
  const compact = useCompactToolbar();
  const look = toolbarLook(active);

  return (
    <Menu.Target>
      {compact ? (
        <Indicator size={8} offset={4} disabled={!active}>
          <Tooltip label={name} position="bottom">
            <ActionIcon {...look} size={TOOLBAR_ACTION_SIZE} aria-label={name}>
              <ArrowsSort size={ICON_SIZE.toolbar} />
            </ActionIcon>
          </Tooltip>
        </Indicator>
      ) : (
        <Button
          {...look}
          h={TOOLBAR_CONTROL_HEIGHT}
          leftSection={<ArrowsSort size={ICON_SIZE.toolbar} />}
          rightSection={<ChevronDown size={ICON_SIZE.inline} />}
          aria-label={name}
          title={name}
        >
          {label}
        </Button>
      )}
    </Menu.Target>
  );
}
