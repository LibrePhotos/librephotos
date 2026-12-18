import { ActionIcon, Slider, Switch, Text, Tooltip } from "@mantine/core";
import { IconMaximize, IconMinus, IconPlus } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MAX_CANVAS_ZOOM, MIN_ZOOM, percentOf, type CanvasZoom } from "../canvas/zoom";
import { useBook } from "../editor/EditorContext";
import { spreadNumbers } from "../strip/stripOrder";
import { useBookView } from "./BookViewContext";
import classes from "./Workspace.module.css";

function usePlace(): string {
  const { t } = useTranslation();
  const { document, selection } = useBook();
  const numbers = spreadNumbers(selection.spread, document.pages.length);
  const shown = numbers.length === 0 ? t("photoBookEditor.cover") : numbers.join("–");
  return t("photoBookEditor.placeOf", { shown, count: document.pages.length });
}

export function Footer({ zoom }: Readonly<{ zoom: CanvasZoom }>): ReactNode {
  const { t } = useTranslation();
  const view = useBookView();
  const place = usePlace();
  return (
    <footer className={classes.footer}>
      <Text size="sm" c="dimmed">
        {place}
      </Text>
      <span className={classes.spacer} />
      <Switch
        size="sm"
        labelPosition="left"
        label={t("photoBookEditor.guides")}
        checked={view.guides}
        onChange={event => view.setGuides(event.currentTarget.checked)}
      />
      <span className={classes.separator} />
      <Tooltip label={t("photoBookEditor.zoomOut")}>
        <ActionIcon variant="subtle" color="gray" aria-label={t("photoBookEditor.zoomOut")} onClick={zoom.zoomOut}>
          <IconMinus size={16} />
        </ActionIcon>
      </Tooltip>
      <Slider
        className={classes.zoomSlider}
        size="sm"
        min={MIN_ZOOM}
        max={MAX_CANVAS_ZOOM}
        step={0.05}
        value={zoom.zoom}
        label={null}
        aria-label={t("photoBookEditor.zoom")}
        thumbLabel={t("photoBookEditor.zoom")}
        onChange={zoom.setZoom}
      />
      <Tooltip label={t("photoBookEditor.zoomIn")}>
        <ActionIcon variant="subtle" color="gray" aria-label={t("photoBookEditor.zoomIn")} onClick={zoom.zoomIn}>
          <IconPlus size={16} />
        </ActionIcon>
      </Tooltip>
      <Text size="sm" fw={700} className={classes.percent}>
        {t("photoBookEditor.percent", { percent: percentOf(zoom.fitPx * zoom.zoom) })}
      </Text>
      <Tooltip label={t("photoBookEditor.fit")}>
        <ActionIcon variant="subtle" color="gray" aria-label={t("photoBookEditor.fit")} onClick={zoom.fit}>
          <IconMaximize size={16} />
        </ActionIcon>
      </Tooltip>
    </footer>
  );
}
