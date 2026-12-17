import { Button, RingProgress } from "@mantine/core";
import { IconMovie } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import classes from "./Export.module.css";
import type { MakeMovie } from "./useMakeMovie";

export function MakeMovieButton({ make, compact = false }: Readonly<{ make: MakeMovie; compact?: boolean }>) {
  const { t } = useTranslation();
  if (make.active) {
    const progress = make.preparing ? 0 : Math.round(make.exported.progress);
    return (
      <Button
        variant="light"
        radius="xl"
        size={compact ? "md" : "sm"}
        onClick={make.show}
        aria-label={t("movieEditor.export.progressLabel", { progress })}
        leftSection={
          <RingProgress
            size={22}
            thickness={3}
            sections={[{ value: progress, color: "var(--mantine-primary-color-filled)" }]}
          />
        }
        className={classes.progressButton}
      >
        {progress}%
      </Button>
    );
  }
  return (
    <Button
      radius="xl"
      size={compact ? "md" : "sm"}
      leftSection={compact ? undefined : <IconMovie size={18} />}
      onClick={make.make}
    >
      {t("movieEditor.makeMovie")}
    </Button>
  );
}
