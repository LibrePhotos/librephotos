import { Combobox, Pill, PillsInput, Text, useCombobox } from "@mantine/core";
import React, { useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { TagOption } from "./TagOption";
import classes from "./TagPicker.module.css";
import type { PickerRules, PickerTag } from "./tagPickerRules";
import { useTagPicker, type PickerHandlers } from "./useTagPicker";

type FieldProps = Readonly<{
  label?: React.ReactNode;
  description?: React.ReactNode;
  placeholder?: string;
  "aria-label"?: string;
  autoFocus?: boolean;
  "data-autofocus"?: boolean;
}>;

type Props = PickerHandlers &
  PickerRules &
  FieldProps &
  Readonly<{
    entries: readonly PickerTag[];
    pills?: React.ReactNode;
    inline?: boolean;
    portalTarget?: HTMLElement | null;
    ref?: React.Ref<HTMLInputElement>;
  }>;

type ListProps = Readonly<{ picker: ReturnType<typeof useTagPicker>; id: string }>;

function OptionRows({ picker, id }: ListProps) {
  const { t } = useTranslation();
  const { rows, more } = picker.list;
  useEffect(() => {
    if (picker.highlight !== null)
      document.getElementById(`${id}-${picker.highlight}`)?.scrollIntoView({ block: "nearest" });
  }, [id, picker.highlight]);
  return (
    <>
      <Combobox.Options className={classes.options}>
        {rows.map((row, index) => (
          <Combobox.Option
            key={row.kind === "create" ? "create" : row.entry.value}
            id={`${id}-${index}`}
            value={String(index)}
            disabled={row.kind === "tag" && row.taken}
            selected={index === picker.highlight}
            className={classes.option}
          >
            <TagOption row={row} />
          </Combobox.Option>
        ))}
      </Combobox.Options>
      {more > 0 && (
        <Text size="xs" c="dimmed" className={classes.more}>
          {t("tagpicker.more", { count: more })}
        </Text>
      )}
    </>
  );
}

export function TagPicker(props: Props) {
  const { entries, taken, creates, limit, pills, inline = false, portalTarget, ref, ...field } = props;
  const id = useId();
  const picker = useTagPicker(entries, { taken, creates, limit }, props);
  const combobox = useCombobox({ opened: picker.open, onOpenedChange: picker.setOpen });
  const hasRows = picker.list.rows.length > 0 || picker.list.more > 0;
  const list = <OptionRows picker={picker} id={id} />;
  return (
    <Combobox
      store={combobox}
      onOptionSubmit={value => picker.pickAt(Number(value))}
      withinPortal={!inline}
      portalProps={portalTarget ? { target: portalTarget } : undefined}
    >
      <Combobox.DropdownTarget>
        <PillsInput label={field.label} description={field.description}>
          <Pill.Group>
            {pills}
            <Combobox.EventsTarget
              withKeyboardNavigation={false}
              withExpandedAttribute
              aria-activedescendant={picker.highlight === null ? undefined : `${id}-${picker.highlight}`}
              data-mantine-stop-propagation={picker.holdsEscape || undefined}
            >
              <PillsInput.Field
                ref={ref}
                value={props.typed}
                placeholder={field.placeholder}
                aria-label={field["aria-label"]}
                autoFocus={field.autoFocus}
                data-autofocus={field["data-autofocus"]}
                onChange={event => picker.type(event.currentTarget.value)}
                onClick={() => picker.setOpen(true)}
                onBlur={() => picker.setOpen(false)}
                onKeyDown={picker.onKeyDown}
                onPaste={picker.onPaste}
              />
            </Combobox.EventsTarget>
          </Pill.Group>
        </PillsInput>
      </Combobox.DropdownTarget>
      {inline ? (
        picker.open && hasRows && <div className={classes.inline}>{list}</div>
      ) : (
        <Combobox.Dropdown hidden={!hasRows}>{picker.open && list}</Combobox.Dropdown>
      )}
    </Combobox>
  );
}
