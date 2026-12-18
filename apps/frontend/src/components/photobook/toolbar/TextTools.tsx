import { PHOTO_BOOK_FONTS, type PhotoBookTextItem } from "@librephotos/api-client";
import { ActionIcon, ColorPicker, Menu, NumberInput, Popover, Select, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconBold,
  IconItalic,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { PHOTO_BOOK_TEXT_SWATCHES } from "../../../theme/palette";
import { editText, type TextPatch } from "../document/items";
import { fitTextHeight } from "../document/textFit";
import { useBook } from "../editor/EditorContext";
import { sharedMeasure } from "../text/draw";
import { familyOf, loadBookFonts, type BookFont } from "../text/fonts";
import { keepEscape } from "./keepEscape";
import classes from "./Toolbar.module.css";
import { ToolButton } from "./ToolButton";

const FONT_KEYS = {
  sans: "photoBookEditor.toolbar.sans",
  serif: "photoBookEditor.toolbar.serif",
  hand: "photoBookEditor.toolbar.hand",
} as const;

const isFont = (value: string | null): value is BookFont => PHOTO_BOOK_FONTS.some(font => font === value);
const faceOf = (font: BookFont): CSSProperties => ({ fontFamily: familyOf(font) });
const SIZE_STEP = 2;

function useTextChange(item: PhotoBookTextItem) {
  const editor = useBook();
  return async (patch: TextPatch) => {
    await loadBookFonts([{ ...item, ...patch }]);
    editor.commands.change(document => fitTextHeight(editText(document, item.id, patch), item.id, sharedMeasure()));
  };
}

function FontSelect({ item, compact }: Readonly<{ item: PhotoBookTextItem; compact: boolean }>) {
  const { t } = useTranslation();
  const change = useTextChange(item);
  return (
    <Select
      size="xs"
      w={compact ? 104 : 150}
      className={classes.fontSelect}
      allowDeselect={false}
      aria-label={t("photoBookEditor.toolbar.font")}
      value={item.font}
      data={PHOTO_BOOK_FONTS.map(font => ({ value: font, label: t(FONT_KEYS[font]) }))}
      onChange={value => {
        if (isFont(value)) void change({ font: value });
      }}
      renderOption={({ option }) => (
        <span style={isFont(option.value) ? faceOf(option.value) : undefined} className={classes.fontOption}>
          {option.label}
        </span>
      )}
      classNames={{ input: classes.fontInput }}
      styles={{ input: faceOf(item.font) }}
      comboboxProps={{ withinPortal: true }}
    />
  );
}

function SizeField({ item, compact }: Readonly<{ item: PhotoBookTextItem; compact: boolean }>) {
  const { t } = useTranslation();
  const change = useTextChange(item);
  return (
    <div className={classes.counter}>
      <ActionIcon
        variant="subtle"
        color="gray"
        size="md"
        className={classes.icon}
        aria-label={t("photoBookEditor.toolbar.smaller")}
        onClick={() => void change({ size: Math.max(6, item.size - SIZE_STEP) })}
      >
        <IconMinus size={14} />
      </ActionIcon>
      {!compact && (
        <NumberInput
          size="xs"
          w={52}
          min={6}
          max={200}
          hideControls
          aria-label={t("photoBookEditor.toolbar.size")}
          value={item.size}
          onKeyDown={event => event.stopPropagation()}
          onChange={value => {
            if (typeof value === "number" && value >= 6 && value <= 200) void change({ size: value });
          }}
          classNames={{ input: classes.sizeInput }}
        />
      )}
      <ActionIcon
        variant="subtle"
        color="gray"
        size="md"
        className={classes.icon}
        aria-label={t("photoBookEditor.toolbar.larger")}
        onClick={() => void change({ size: Math.min(200, item.size + SIZE_STEP) })}
      >
        <IconPlus size={14} />
      </ActionIcon>
    </div>
  );
}

const PHONE_PICKER_PX = 330;

function ColourButton({ item, compact }: Readonly<{ item: PhotoBookTextItem; compact: boolean }>) {
  const { t } = useTranslation();
  const change = useTextChange(item);
  const [opened, { toggle, close }] = useDisclosure(false);
  const swatch: CSSProperties = { background: item.colour };
  return (
    <Popover
      trapFocus
      opened={opened}
      onChange={open => (open ? undefined : close())}
      position="bottom"
      width={compact ? PHONE_PICKER_PX : undefined}
    >
      <Popover.Target>
        <Tooltip label={t("photoBookEditor.toolbar.colour")}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="lg"
            className={classes.icon}
            aria-label={t("photoBookEditor.toolbar.colour")}
            onClick={toggle}
          >
            <span className={classes.swatch} style={swatch} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown onKeyDown={keepEscape}>
        <ColorPicker
          format="hex"
          fullWidth={compact}
          value={item.colour}
          swatches={[...PHOTO_BOOK_TEXT_SWATCHES]}
          swatchesPerRow={6}
          onChangeEnd={value => void change({ colour: value.toLowerCase() })}
        />
      </Popover.Dropdown>
    </Popover>
  );
}

const ALIGNS = [
  { value: "left", icon: IconAlignLeft, label: "photoBookEditor.toolbar.alignLeft" },
  { value: "center", icon: IconAlignCenter, label: "photoBookEditor.toolbar.alignCentre" },
  { value: "right", icon: IconAlignRight, label: "photoBookEditor.toolbar.alignRight" },
] as const;

export function TextTools({ item, compact }: Readonly<{ item: PhotoBookTextItem; compact: boolean }>) {
  const { t } = useTranslation();
  const change = useTextChange(item);
  return (
    <>
      <FontSelect item={item} compact={compact} />
      <SizeField item={item} compact={compact} />
      <ColourButton item={item} compact={compact} />
      <ToolButton
        label={t("photoBookEditor.toolbar.bold")}
        icon={<IconBold size={18} />}
        iconOnly
        pressed={item.bold}
        onClick={() => void change({ bold: !item.bold })}
      />
      {!compact && (
        <ToolButton
          label={t("photoBookEditor.toolbar.italic")}
          icon={<IconItalic size={18} />}
          iconOnly
          pressed={item.italic}
          onClick={() => void change({ italic: !item.italic })}
        />
      )}
      {!compact && <span className={classes.separator} />}
      {!compact &&
        ALIGNS.map(align => {
          const AlignIcon = align.icon;
          return (
            <ToolButton
              key={align.value}
              label={t(align.label)}
              icon={<AlignIcon size={18} />}
              iconOnly
              pressed={item.align === align.value}
              onClick={() => void change({ align: align.value })}
            />
          );
        })}
    </>
  );
}

export function TextMenuItems({ item }: Readonly<{ item: PhotoBookTextItem }>) {
  const { t } = useTranslation();
  const change = useTextChange(item);
  return (
    <>
      <Menu.Item leftSection={<IconItalic size={16} />} onClick={() => void change({ italic: !item.italic })}>
        {t("photoBookEditor.toolbar.italic")}
      </Menu.Item>
      {ALIGNS.map(align => {
        const AlignIcon = align.icon;
        return (
          <Menu.Item
            key={align.value}
            leftSection={<AlignIcon size={16} />}
            onClick={() => void change({ align: align.value })}
          >
            {t(align.label)}
          </Menu.Item>
        );
      })}
      <Menu.Divider />
    </>
  );
}
