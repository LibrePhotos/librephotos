import type { PhotoBookPhotoItem } from "@librephotos/api-client";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { Badge, Popover, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconAlertTriangle,
  IconArrowsExchange,
  IconBorderRadius,
  IconCrop,
  IconReplace,
  IconTextCaption,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { setFit, setRadius } from "../document/photos";
import { useBook } from "../editor/EditorContext";
import { repositionSelection } from "../editor/selection";
import { effectiveDpi } from "../layout/placement";
import { useBookView } from "../workspace/BookViewContext";
import { CaptionPopover } from "./CaptionPopover";
import { keepEscape } from "./keepEscape";
import classes from "./Toolbar.module.css";
import { ToolButton } from "./ToolButton";
import { sliderSpec, useBookLiveEdit } from "./useBookLiveEdit";

const RADIUS_SPEC = sliderSpec(0, 50, 0, 1);
const LOW_DPI = 150;

export function DpiChip({ item }: Readonly<{ item: PhotoBookPhotoItem }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const photo = item.photo_id === null ? undefined : editor.photos[item.photo_id];
  const dpi = photo?.available === true ? effectiveDpi(item, photo) : null;
  if (dpi === null || dpi >= LOW_DPI) return null;
  return (
    <Tooltip label={t("photoBookEditor.toolbar.lowDpiFix")} multiline maw={240}>
      <Badge
        color="orange"
        variant="light"
        size="lg"
        radius="sm"
        leftSection={<IconAlertTriangle size={14} />}
        tabIndex={0}
        className={classes.chip}
      >
        {t("photoBookEditor.toolbar.dpi", { dpi: Math.round(dpi) })}
      </Badge>
    </Tooltip>
  );
}

function RadiusButton({ item }: Readonly<{ item: PhotoBookPhotoItem }>) {
  const { t } = useTranslation();
  const [opened, { toggle, close }] = useDisclosure(false);
  const radius = useBookLiveEdit((document, value) => setRadius(document, [item.id], value), 0);
  return (
    <Popover trapFocus opened={opened} onChange={open => (open ? undefined : close())} position="bottom" width={240}>
      <Popover.Target>
        <span className={classes.target}>
          <ToolButton
            label={t("photoBookEditor.toolbar.corners")}
            icon={<IconBorderRadius size={16} />}
            iconOnly
            pressed={item.fit === "fill" && item.radius > 0}
            reason={item.fit === "fit" ? t("photoBookEditor.toolbar.cornersFill") : null}
            onClick={toggle}
          />
        </span>
      </Popover.Target>
      <Popover.Dropdown onKeyDown={keepEscape} className={classes.touchSliders}>
        <ValueSlider
          label={t("photoBookEditor.toolbar.corners")}
          spec={RADIUS_SPEC}
          value={Math.min(item.radius, RADIUS_SPEC.max)}
          unit="mm"
          {...radius}
        />
      </Popover.Dropdown>
    </Popover>
  );
}

export function PhotoMainTools({ item, compact }: Readonly<{ item: PhotoBookPhotoItem; compact: boolean }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const empty = item.photo_id === null ? t("photoBookEditor.toolbar.emptyFrame") : null;
  return (
    <>
      <ToolButton
        label={t("photoBookEditor.toolbar.replace")}
        icon={<IconReplace size={16} />}
        iconOnly={compact}
        pressed={view.tool === "replace"}
        onClick={() => {
          view.setTool(view.tool === "replace" ? "select" : "replace");
          view.openPanel("photos");
        }}
      />
      <ToolButton
        label={t("photoBookEditor.toolbar.reposition")}
        icon={<IconCrop size={16} />}
        iconOnly={compact}
        shortcut="Enter"
        reason={empty}
        pressed={editor.selection.reposition === item.id}
        onClick={() =>
          editor.commands.select(
            repositionSelection(editor.selection, editor.selection.reposition === item.id ? null : item.id)
          )
        }
      />
      <CaptionPopover item={item}>
        {toggle => (
          <ToolButton
            label={t("photoBookEditor.toolbar.caption")}
            icon={<IconTextCaption size={16} />}
            iconOnly={compact}
            reason={empty}
            onClick={toggle}
          />
        )}
      </CaptionPopover>
      <ToolButton
        label={t("photoBookEditor.toolbar.swap")}
        icon={<IconArrowsExchange size={16} />}
        iconOnly={compact}
        reason={empty}
        pressed={view.tool === "swap"}
        onClick={() => view.setTool(view.tool === "swap" ? "select" : "swap")}
      />
    </>
  );
}

export function PhotoLookTools({ item }: Readonly<{ item: PhotoBookPhotoItem }>) {
  const { t } = useTranslation();
  const editor = useBook();
  return (
    <>
      <Segmented
        value={item.fit}
        aria-label={t("photoBookEditor.toolbar.fitFill")}
        onChange={value => editor.commands.change(document => setFit(document, [item.id], value))}
        segments={[
          { value: "fit", label: t("photoBookEditor.toolbar.fit") },
          { value: "fill", label: t("photoBookEditor.toolbar.fill") },
        ]}
      />
      <RadiusButton item={item} />
    </>
  );
}
