import { ActionIcon, Anchor, Group, Popover, Stack, Text, UnstyledButton } from "@mantine/core";
import { useTimeout } from "@mantine/hooks";
import { IconAlertTriangle, IconCheck, IconDownload, IconInfoCircle, IconMinus, IconPlus } from "@tabler/icons-react";
import React, { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DriveProblem } from "../../api_client/media/mediaUrl";
import { MAX_SCALE } from "./lightboxView";
import type { OriginalZoomPlan, PixelSize, PreviewReason } from "./originalZoom";
import classes from "./ResolutionChip.module.css";
import type { OriginalImageStatus } from "./useOriginalImage";
import { ZoomStepContext, type ZoomStep } from "./zoomStep";

export type ChipState =
  | { kind: "loading" }
  | { kind: "original"; size: PixelSize | null }
  | { kind: "failed" | DriveProblem }
  | { kind: "preview"; reason: PreviewReason };

export function chipState(
  plan: OriginalZoomPlan,
  original: { status: OriginalImageStatus; size: PixelSize | null }
): ChipState | null {
  switch (plan.kind) {
    case "none":
      return null;
    case "original":
    case "preview":
      return plan;
    case "load":
      if (original.status === "loaded") return { kind: "original", size: original.size };
      return original.status === "loading" || original.status === "idle"
        ? { kind: "loading" }
        : { kind: original.status };
  }
}

const SIZE_SHOWN_MS = 2000;
const GLYPH = 14;

type Props = Readonly<{
  state: ChipState | null;
  scale: number;
  onRetry: () => void;
  edited: boolean;
  downloadUrl: string | null;
}>;

export function ResolutionChip({ state, scale, onRetry, edited, downloadUrl }: Props) {
  const stepZoom = useContext(ZoomStepContext);
  const [compact, setCompact] = useState(false);
  const visible = scale > 1;
  const sized = visible && state?.kind === "original" && state.size !== null;
  const { start, clear } = useTimeout(() => setCompact(true), SIZE_SHOWN_MS);
  useEffect(() => {
    if (sized) start();
    return clear;
  }, [sized, start, clear]);

  if (!visible || (!state && !stepZoom)) return null;
  return (
    <div className={classes.bar} data-own-gesture>
      {stepZoom && <ZoomSteps scale={scale} onStep={stepZoom} />}
      {stepZoom && state && <span className={classes.divider} aria-hidden />}
      {state && (
        <div className={classes.status} role="status">
          <ChipContent state={state} compact={compact} onRetry={onRetry} edited={edited} downloadUrl={downloadUrl} />
        </div>
      )}
      {state?.kind === "loading" && (
        <span className={classes.track} aria-hidden>
          <span className={classes.sweep} />
        </span>
      )}
    </div>
  );
}

function ZoomSteps({ scale, onStep }: Readonly<{ scale: number; onStep: ZoomStep }>) {
  const { t } = useTranslation();
  return (
    <Group gap={2} wrap="nowrap" className={classes.zoom}>
      <ActionIcon
        variant="subtle"
        color="white"
        radius="xl"
        size={32}
        aria-label={t("lightbox.controls.zoomout")}
        onClick={() => onStep(-1)}
      >
        <IconMinus size={16} />
      </ActionIcon>
      <span className={classes.percent}>
        {t("lightbox.controls.zoompercent", { percent: Math.round(scale * 100) })}
      </span>
      <ActionIcon
        variant="subtle"
        color="white"
        radius="xl"
        size={32}
        aria-label={t("lightbox.controls.zoomin")}
        disabled={scale >= MAX_SCALE}
        onClick={() => onStep(1)}
      >
        <IconPlus size={16} />
      </ActionIcon>
    </Group>
  );
}

function Why({ children }: Readonly<{ children: React.ReactNode }>) {
  const { t } = useTranslation();
  return (
    <Popover position="top" withArrow shadow="md" width={260}>
      <Popover.Target>
        <ActionIcon variant="subtle" color="white" radius="xl" size={28} aria-label={t("lightbox.original.why")}>
          <IconInfoCircle size={GLYPH + 2} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap={6}>{children}</Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

function ChipContent({
  state,
  compact,
  onRetry,
  edited,
  downloadUrl,
}: Readonly<Omit<Props, "state" | "scale"> & { state: ChipState; compact: boolean }>) {
  const { t } = useTranslation();
  const shown = edited ? t("lightbox.original.edited.shown") : t("lightbox.original.shown");
  const failed = edited ? t("lightbox.original.edited.failed") : t("lightbox.original.failed");
  const sizeLabel = (size: PixelSize) =>
    edited
      ? t("lightbox.original.edited.shownsize", { width: size.width, height: size.height })
      : t("lightbox.original.shownsize", { width: size.width, height: size.height });
  switch (state.kind) {
    case "loading":
      return (
        <Text size="xs" className={classes.muted}>
          {edited ? t("lightbox.original.edited.loading") : t("lightbox.original.loading")}
        </Text>
      );
    case "original":
      return (
        <Group gap={6} wrap="nowrap">
          <IconCheck size={GLYPH} stroke={2.4} className={classes.check} aria-hidden />
          <Text size="xs" truncate="end" className={classes.shrink}>
            {state.size && !compact ? sizeLabel(state.size) : shown}
          </Text>
        </Group>
      );
    case "failed":
    case "driveaway":
    case "anotherdrive":
      return (
        <Group gap={6} wrap="nowrap">
          <IconAlertTriangle size={GLYPH} className={classes.warning} aria-hidden />
          <Text size="xs" truncate="end" className={classes.shrink}>
            {failed}
          </Text>
          {state.kind !== "failed" && (
            <Why>
              <Text size="sm">{t(`lightbox.original.${state.kind}`)}</Text>
            </Why>
          )}
          <UnstyledButton className={classes.action} onClick={onRetry}>
            {t("lightbox.original.retry")}
          </UnstyledButton>
        </Group>
      );
    case "preview":
      return (
        <Group gap={2} wrap="nowrap">
          <Text size="xs" className={classes.muted}>
            {t("lightbox.original.preview")}
          </Text>
          <Why>
            <Text size="sm">{t(`lightbox.original.reason.${state.reason}`)}</Text>
            {downloadUrl !== null && (
              <Anchor href={downloadUrl} download size="sm" className={classes.download}>
                <IconDownload size={GLYPH} aria-hidden /> {t("lightbox.original.download")}
              </Anchor>
            )}
          </Why>
        </Group>
      );
  }
}
