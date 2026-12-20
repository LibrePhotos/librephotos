import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import { IconArrowBigDown, IconArrowBigUp, IconCopy, IconDots, IconTrash } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { arrange, duplicateItems, removeItems } from "../document/items";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import { keepEscape } from "./keepEscape";
import classes from "./Toolbar.module.css";
import { ToolButton } from "./ToolButton";

function useItemActions(ids: readonly string[]) {
  const editor = useBook();
  return {
    duplicate: () => {
      const result = duplicateItems(editor.document, ids);
      if (result.ids.length === 0) return;
      editor.commands.change(() => result.document, selectItems(result.document, editor.selection, result.ids));
    },
    remove: () =>
      editor.commands.change(document => removeItems(document, ids), {
        ...editor.selection,
        items: [],
        editing: null,
        reposition: null,
      }),
    forward: () => {
      const id = ids[0];
      if (id !== undefined) editor.commands.change(document => arrange(document, id, "forward"));
    },
    backward: () => {
      const id = ids[0];
      if (id !== undefined) editor.commands.change(document => arrange(document, id, "backward"));
    },
  };
}

export function DeleteButton({ ids }: Readonly<{ ids: readonly string[] }>) {
  const { t } = useTranslation();
  const actions = useItemActions(ids);
  return (
    <ToolButton
      label={t("photoBookEditor.toolbar.delete")}
      icon={<IconTrash size={18} />}
      iconOnly
      shortcut="Delete"
      onClick={actions.remove}
    />
  );
}

export function DuplicateDelete({ ids }: Readonly<{ ids: readonly string[] }>) {
  const { t } = useTranslation();
  const actions = useItemActions(ids);
  return (
    <>
      <ToolButton
        label={t("photoBookEditor.toolbar.duplicate")}
        icon={<IconCopy size={18} />}
        iconOnly
        shortcut="Ctrl+D"
        onClick={actions.duplicate}
      />
      <DeleteButton ids={ids} />
    </>
  );
}

export function MoreMenu({
  ids,
  withArrange,
  withDuplicate,
  withDelete = false,
  extra,
}: Readonly<{
  ids: readonly string[];
  withArrange: boolean;
  withDuplicate: boolean;
  withDelete?: boolean;
  extra?: ReactNode;
}>) {
  const { t } = useTranslation();
  const actions = useItemActions(ids);
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Tooltip label={t("photoBookEditor.toolbar.more")}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="lg"
            className={classes.icon}
            aria-label={t("photoBookEditor.toolbar.more")}
          >
            <IconDots size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown className={classes.menu} onKeyDown={keepEscape}>
        {extra}
        {withArrange && (
          <>
            <Menu.Item leftSection={<IconArrowBigUp size={16} />} onClick={actions.forward}>
              {t("photoBookEditor.toolbar.forward")}
            </Menu.Item>
            <Menu.Item leftSection={<IconArrowBigDown size={16} />} onClick={actions.backward}>
              {t("photoBookEditor.toolbar.backward")}
            </Menu.Item>
          </>
        )}
        {withDuplicate && (
          <Menu.Item leftSection={<IconCopy size={16} />} onClick={actions.duplicate}>
            {t("photoBookEditor.toolbar.duplicate")}
          </Menu.Item>
        )}
        {withDelete && (
          <Menu.Item leftSection={<IconTrash size={16} />} color="red" onClick={actions.remove}>
            {t("photoBookEditor.toolbar.delete")}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
