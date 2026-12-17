import { Text } from "@mantine/core";
import { IconDiamond } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import { formatPosition } from "../timeline/format";
import classes from "./TrimEditor.module.css";

type Props = Readonly<{
  exact: boolean;
  start: number;
  keyframe: number | null;
  onChange: (exact: boolean) => void;
}>;

export function cutNote(exact: boolean, start: number, keyframe: number | null): "exact" | "keyframe" | null {
  if (exact) return "exact";
  if (keyframe !== null && start - keyframe > 0.005) return "keyframe";
  return null;
}

export function CutSwitch({ exact, onChange }: Pick<Props, "exact" | "onChange">) {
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

export function CutNote({ exact, start, keyframe }: Omit<Props, "onChange">) {
  const { t } = useTranslation();
  const note = cutNote(exact, start, keyframe);
  if (note === null) return null;
  return (
    <Text size="xs" c="dimmed" className={classes.note} aria-live="polite">
      <IconDiamond size={12} aria-hidden />
      {note === "exact" ? t("trim.encodesAgain") : t("trim.startsAt", { time: formatPosition(keyframe ?? start) })}
    </Text>
  );
}
