import { Text } from "@mantine/core";
import { IconDiamond } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { formatPosition } from "../timeline/format";
import classes from "./TrimEditor.module.css";
import { cutNoteOf, type TrimRange } from "./trimState";

type SwitchProps = Readonly<{ exact: boolean; onChange: (exact: boolean) => void }>;

export function CutSwitch({ exact, onChange }: SwitchProps) {
  const { t } = useTranslation();
  return (
    <div className={classes.cutSwitch}>
      <Segmented<"fast" | "exact">
        aria-label={t("trim.cut")}
        value={exact ? "exact" : "fast"}
        onChange={value => onChange(value === "exact")}
        segments={[
          { value: "fast", label: t("trim.fast") },
          { value: "exact", label: t("trim.exact") },
        ]}
      />
    </div>
  );
}

type NoteProps = Readonly<{ range: TrimRange; keyframe: number | null; duration: number }>;

export function CutNote({ range, keyframe, duration }: NoteProps) {
  const { t } = useTranslation();
  const note = cutNoteOf(range, keyframe, duration);
  if (note === null) return null;
  return (
    <Text size="xs" c="dimmed" className={classes.note} aria-live="polite">
      <IconDiamond size={12} aria-hidden />
      {note === "encodes" ? t("trim.encodesAgain") : t("trim.startsAt", { time: formatPosition(keyframe ?? 0) })}
    </Text>
  );
}
