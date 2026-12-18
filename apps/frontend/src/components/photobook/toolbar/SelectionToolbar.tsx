import { Menu, Text } from "@mantine/core";
import { IconPhoto } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { setFit } from "../document/photos";
import { useBook } from "../editor/EditorContext";
import { AlignMenu, AlignTools } from "./AlignTools";
import { DeleteButton, DuplicateDelete, MoreMenu } from "./ItemActions";
import { PageTools } from "./PageTools";
import { DpiChip, PhotoLookTools, PhotoMainTools } from "./PhotoTools";
import { selectedOf } from "./selected";
import { TextMenuItems, TextTools } from "./TextTools";
import classes from "./Toolbar.module.css";

function Label({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Text fw={700} size="sm" className={classes.name}>
      {children}
    </Text>
  );
}

function DesktopToolbar() {
  const { t } = useTranslation();
  const editor = useBook();
  const selected = selectedOf(editor.document, editor.selection);
  if (selected.kind === "none") {
    return (
      <div className={classes.row}>
        <PageTools compact={false} />
      </div>
    );
  }
  if (selected.kind === "many") {
    return (
      <div className={classes.row}>
        <Label>{t("photoBookEditor.toolbar.itemCount", { count: selected.ids.length })}</Label>
        <AlignTools ids={selected.ids} />
        <span className={classes.grow} />
        <DuplicateDelete ids={selected.ids} />
      </div>
    );
  }
  if (selected.kind === "text") {
    return (
      <div className={classes.row}>
        <Label>{t("photoBookEditor.toolbar.text")}</Label>
        <TextTools item={selected.item} compact={false} />
        <span className={classes.grow} />
        <DuplicateDelete ids={[selected.item.id]} />
        <MoreMenu ids={[selected.item.id]} withArrange withDuplicate={false} />
      </div>
    );
  }
  return (
    <div className={classes.row}>
      <Label>{t("photoBookEditor.toolbar.photo")}</Label>
      <PhotoMainTools item={selected.item} compact={false} />
      <span className={classes.separator} />
      <PhotoLookTools item={selected.item} />
      <DpiChip item={selected.item} />
      <span className={classes.grow} />
      <DuplicateDelete ids={[selected.item.id]} />
      <MoreMenu ids={[selected.item.id]} withArrange withDuplicate={false} />
    </div>
  );
}

function CompactPhotoExtras({ itemId, fit }: Readonly<{ itemId: string; fit: "fit" | "fill" }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const other = fit === "fill" ? "fit" : "fill";
  return (
    <>
      <Menu.Item
        leftSection={<IconPhoto size={16} />}
        onClick={() => editor.commands.change(document => setFit(document, [itemId], other))}
      >
        {other === "fit" ? t("photoBookEditor.toolbar.showWhole") : t("photoBookEditor.toolbar.fillFrame")}
      </Menu.Item>
      <Menu.Divider />
    </>
  );
}

function CompactToolbar() {
  const editor = useBook();
  const selected = selectedOf(editor.document, editor.selection);
  if (selected.kind === "none") {
    return (
      <div className={classes.compact}>
        <PageTools compact />
      </div>
    );
  }
  if (selected.kind === "many") {
    return (
      <div className={classes.compact}>
        <AlignMenu ids={selected.ids} />
        <DuplicateDelete ids={selected.ids} />
      </div>
    );
  }
  if (selected.kind === "text") {
    return (
      <div className={classes.compact}>
        <TextTools item={selected.item} compact />
        <MoreMenu
          ids={[selected.item.id]}
          withArrange
          withDuplicate
          withDelete
          extra={<TextMenuItems item={selected.item} />}
        />
      </div>
    );
  }
  return (
    <div className={classes.compact}>
      <PhotoMainTools item={selected.item} compact />
      <span className={classes.separator} />
      <DeleteButton ids={[selected.item.id]} />
      <MoreMenu
        ids={[selected.item.id]}
        withArrange
        withDuplicate
        extra={<CompactPhotoExtras itemId={selected.item.id} fit={selected.item.fit} />}
      />
    </div>
  );
}

export function SelectionToolbar({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  return compact ? <CompactToolbar /> : <DesktopToolbar />;
}
