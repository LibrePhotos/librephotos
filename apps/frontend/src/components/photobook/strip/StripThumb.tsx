import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ActionIcon, Menu, UnstyledButton } from "@mantine/core";
import { IconCopy, IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { SpreadView } from "../canvas/PageView";
import { useBook } from "../editor/EditorContext";
import classes from "./Strip.module.css";

export type ThumbActions = Readonly<{
  go: (spread: number) => void;
  addAfter: (spread: number) => void;
  duplicate: (spread: number) => void;
  remove: (spread: number) => void;
}>;

export type ThumbBlocks = Readonly<{
  add: string | null;
  duplicate: string | null;
  remove: string | null;
  movable: boolean;
}>;

type StripThumbProps = Readonly<{
  id: string;
  index: number;
  label: string;
  width: number;
  current: boolean;
  blocks: ThumbBlocks;
  actions: ThumbActions;
}>;

export function StripThumb({ id, index, label, width, current, blocks, actions }: StripThumbProps): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const sortable = useSortable({ id, disabled: !blocks.movable });
  const element = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (current) element.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  const style: CSSProperties = {
    transform: CSS.Translate.toString(sortable.transform),
    transition: sortable.transition,
  };
  const setRef = (node: HTMLDivElement | null) => {
    element.current = node;
    sortable.setNodeRef(node);
  };
  return (
    <div
      ref={setRef}
      className={classes.thumb}
      style={style}
      data-current={current || undefined}
      data-dragging={sortable.isDragging || undefined}
    >
      <UnstyledButton
        className={classes.pick}
        aria-label={label}
        aria-current={current ? "page" : undefined}
        onClick={() => actions.go(index)}
        {...sortable.attributes}
        aria-disabled={undefined}
        {...sortable.listeners}
      >
        <span className={classes.picture}>
          <SpreadView document={editor.document} spreadIndex={index} photos={editor.photos} width={width} />
        </span>
        <span className={classes.label} aria-hidden>
          {label}
        </span>
      </UnstyledButton>
      <Menu position="top" withinPortal>
        <Menu.Target>
          <ActionIcon
            className={classes.more}
            size="sm"
            radius="xl"
            variant="filled"
            color="dark"
            aria-label={t("photoBookEditor.strip.more", { label })}
          >
            <IconDots size={14} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <DisabledReason reason={blocks.add}>
            <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => actions.addAfter(index)}>
              {t("photoBookEditor.strip.addPages")}
            </Menu.Item>
          </DisabledReason>
          {blocks.duplicate !== "hidden" && (
            <DisabledReason reason={blocks.duplicate}>
              <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => actions.duplicate(index)}>
                {t("photoBookEditor.strip.duplicate")}
              </Menu.Item>
            </DisabledReason>
          )}
          <DisabledReason reason={blocks.remove}>
            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => actions.remove(index)}>
              {t("photoBookEditor.strip.delete")}
            </Menu.Item>
          </DisabledReason>
        </Menu.Dropdown>
      </Menu>
    </div>
  );
}
