import {
  Center,
  Loader,
  Menu,
  Portal,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
  type ActionIconProps,
  type TooltipProps,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { cloneElement, useId, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { useT } from "../i18n";
import { isMac, modKey } from "../platform";
import classes from "./hostControls.module.css";

export const TOOLBAR_ICON_SIZE = 20;

export const TOOLBAR_BUTTON = { variant: "subtle", color: "gray", size: 40, radius: "xl" } as const satisfies ActionIconProps;

const COMPACT_VIEWER_QUERY = "(max-width: 599px)";

export function useCompactViewer(): boolean {
  return useMediaQuery(COMPACT_VIEWER_QUERY, undefined, { getInitialValueInEffect: false });
}

export function PageLoader({ label }: Readonly<{ label?: string }>) {
  const t = useT();
  return (
    <Center mih={240} py="xl" role="status" aria-label={label ?? t("loading")}>
      <Stack align="center" gap="sm">
        <Loader size="lg" />
        {label !== undefined && (
          <Text c="dimmed" size="sm" ta="center">
            {label}
          </Text>
        )}
      </Stack>
    </Center>
  );
}

type Segment<V extends string> = Readonly<{ value: V; label: ReactNode }>;

type SegmentedProps<V extends string> = Readonly<{
  value: V;
  onChange: (value: V) => void;
  segments: readonly Segment<V>[];
  "aria-label"?: string;
}>;

export function Segmented<V extends string>({ value, onChange, segments, "aria-label": label }: SegmentedProps<V>) {
  return (
    <SegmentedControl
      value={value}
      aria-label={label}
      radius="xl"
      classNames={{ root: classes.segments, indicator: classes.segmentShown, label: classes.segment }}
      onChange={next => {
        const segment = segments.find(candidate => candidate.value === next);
        if (segment) onChange(segment.value);
      }}
      data={[...segments]}
    />
  );
}

export function menuShortcut(key: string) {
  const mod = key.startsWith("mod+");
  const bare = mod ? key.slice("mod+".length) : key;
  const cap = bare.length === 1 ? bare.toUpperCase() : bare;
  const shown = mod ? `${modKey()}${isMac ? "" : "+"}${cap}` : cap;
  return {
    rightSection: <kbd className={classes.shortcut} data-keys={shown} aria-hidden />,
    "aria-keyshortcuts": mod ? `${isMac ? "Meta" : "Control"}+${cap}` : cap,
  };
}

type ControlProps = {
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  className?: string;
  "aria-disabled"?: boolean;
  "aria-describedby"?: string;
  "data-disabled"?: boolean;
  closeMenuOnClick?: boolean;
};

type DisabledReasonProps = Readonly<{
  reason?: string | false | null;
  label?: string;
  position?: TooltipProps["position"];
  opened?: boolean;
  children: ReactElement<ControlProps>;
}>;

const REASON_EVENTS = { hover: true, focus: true, touch: true };

function ignoreClick(event: MouseEvent<HTMLElement>): void {
  event.preventDefault();
  event.stopPropagation();
}

export function DisabledReason({ reason, label, position, opened, children }: DisabledReasonProps) {
  const reasonId = useId();
  if (!reason) {
    if (!label) return children;
    return (
      <Tooltip label={label} position={position} opened={opened}>
        {children}
      </Tooltip>
    );
  }
  const control = cloneElement(children, {
    ...(children.type === Menu.Item
      ? { className: [children.props.className, classes.menuItemOff].filter(Boolean).join(" "), closeMenuOnClick: false }
      : { "data-disabled": true }),
    "aria-disabled": true,
    "aria-describedby": reasonId,
    onClick: ignoreClick,
  });
  return (
    <>
      <Tooltip
        position={position}
        events={REASON_EVENTS}
        multiline
        maw={280}
        label={
          <>
            {label && <Text size="sm">{label}</Text>}
            <Text size={label ? "xs" : "sm"} opacity={label ? 0.8 : 1}>
              {reason}
            </Text>
          </>
        }
      >
        {control}
      </Tooltip>
      <Portal>
        <VisuallyHidden id={reasonId}>{reason}</VisuallyHidden>
      </Portal>
    </>
  );
}
