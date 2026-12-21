import { FolderKind } from "@librephotos/api-client";
import { Group, Loader, Text, type RenderTreeNodePayload } from "@mantine/core";
import {
  IconChevronRight,
  IconDeviceDesktop,
  IconDevicesPc,
  IconDeviceUsb,
  IconDownload,
  IconFileText,
  IconFolder,
  IconFolderOpen,
  IconHome,
  IconPhoto,
} from "@tabler/icons-react";
import React from "react";
import classes from "./FolderRow.module.css";

const ICONS = {
  home: IconHome,
  drive: IconDeviceUsb,
  system_drive: IconDevicesPc,
  pictures: IconPhoto,
  desktop: IconDeviceDesktop,
  documents: IconFileText,
  downloads: IconDownload,
} as const;

type Props = RenderTreeNodePayload &
  Readonly<{ loading: boolean; problem: string | null; onChoose: (path: string) => void }>;

export function FolderRow(props: Props) {
  const { node, tree, expanded, selected, hasChildren, elementProps, loading, problem, onChoose } = props;
  const kind = FolderKind.optional().parse(node.nodeProps?.kind);
  const onlyOpens = kind === "home" || kind === "system_drive";
  const FolderIcon = expanded ? IconFolderOpen : IconFolder;
  const Icon = kind && kind !== "folder" ? ICONS[kind] : FolderIcon;
  const toggle = () => tree.toggleExpanded(node.value);
  return (
    <Group
      {...elementProps}
      className={`${elementProps.className} ${classes.row}`}
      gap={6}
      wrap="nowrap"
      onClick={event => {
        elementProps.onClick(event);
        if (onlyOpens) toggle();
        else onChoose(node.value);
      }}
    >
      <span
        className={classes.chevron}
        data-expanded={expanded || undefined}
        data-empty={!hasChildren || undefined}
        onClick={event => {
          event.stopPropagation();
          toggle();
        }}
        aria-hidden
      >
        <IconChevronRight size={14} />
      </span>
      <Icon className={classes.icon} size={16} aria-hidden />
      <span className={classes.name}>
        {node.label}
        {problem && expanded && !selected && (
          <Text span size="xs" c="red" display="block">
            {problem}
          </Text>
        )}
      </span>
      {loading && <Loader size={12} />}
    </Group>
  );
}
