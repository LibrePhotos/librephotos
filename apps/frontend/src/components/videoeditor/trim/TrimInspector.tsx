import { PanelSection } from "@librephotos/photo-editor/controls/PanelSection";
import { Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { CutNote, CutSwitch } from "./CutChoice";
import { TimeField } from "./TimeField";
import classes from "./TrimEditor.module.css";
import { fitsOtherEdge, type TrimRange } from "./trimState";
import { formatKeep } from "./trimTime";

type Props = Readonly<{
  range: TrimRange;
  duration: number;
  keyframe: number | null;
  kept: number;
  onStart: (time: number) => void;
  onEnd: (time: number) => void;
  onExact: (exact: boolean) => void;
  onReset: () => void;
  changed: boolean;
}>;

export function TrimInspector({ range, duration, keyframe, kept, onStart, onEnd, onExact, onReset, changed }: Props) {
  const { t } = useTranslation();
  return (
    <aside className={classes.inspector} aria-label={t("trim.title")}>
      <div className={classes.keep}>
        <Text size="xs" c="dimmed">
          {t("trim.keep")}
        </Text>
        <Text className={classes.keepValue}>{formatKeep(kept)}</Text>
        <Text size="xs" c="dimmed" className={classes.numbers}>
          {t("trim.of", { length: formatKeep(duration) })}
        </Text>
      </div>
      <PanelSection title={t("trim.title")} onReset={onReset} changed={changed}>
        <div className={classes.fields}>
          <TimeField
            label={t("trim.in")}
            value={range.start}
            accepts={time => fitsOtherEdge(range, "start", time)}
            onChange={onStart}
          />
          <TimeField
            label={t("trim.out")}
            value={range.end}
            accepts={time => fitsOtherEdge(range, "end", time)}
            onChange={onEnd}
          />
        </div>
      </PanelSection>
      <PanelSection title={t("trim.cut")}>
        <CutSwitch exact={range.exact} onChange={onExact} />
        <CutNote range={range} keyframe={keyframe} duration={duration} />
      </PanelSection>
    </aside>
  );
}
