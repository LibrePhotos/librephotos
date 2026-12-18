import { Button, CloseButton, Group, Progress, Text } from "@mantine/core";
import { IconAlertTriangle, IconDownload, IconPlayerPlay } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import { FloatingCard } from "../../common/surfaces/FloatingCard";
import { useEditor, useEditorLayout } from "../editor/EditorContext";
import { pictureUrlOf } from "../shared/mediaReader";
import classes from "./Export.module.css";
import type { ExportProblem } from "./exportErrors";
import type { MakeMovie } from "./useMakeMovie";

const PROBLEM_TEXT: Record<Exclude<ExportProblem["kind"], "missing" | "failed">, ParseKeys> = {
  empty: "movieEditor.export.empty",
  running: "movieEditor.export.running",
  unsaved: "movieEditor.export.unsaved",
};

function useProblemText(problem: ExportProblem): string {
  const { t } = useTranslation();
  if (problem.kind === "missing") {
    return t("movieEditor.export.missing", { count: problem.numbers.length, clips: problem.numbers.join(", ") });
  }
  if (problem.kind === "failed") return t("movieEditor.export.failed");
  return t(PROBLEM_TEXT[problem.kind]);
}

function ProblemBody({ problem, make }: Readonly<{ problem: ExportProblem; make: MakeMovie }>) {
  const { t } = useTranslation();
  const text = useProblemText(problem);
  return (
    <>
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <IconAlertTriangle size={20} className={classes.warn} />
        <div className={classes.grow}>
          <Text size="sm">{text}</Text>
          {problem.kind === "failed" && problem.reason !== null && (
            <Text size="xs" c="dimmed" mt={4}>
              {problem.reason}
            </Text>
          )}
        </div>
      </Group>
      <Group justify="flex-end" gap="xs" mt="sm">
        <Button variant="subtle" color="gray" onClick={make.dismiss}>
          {t("movieEditor.export.close")}
        </Button>
        {problem.kind !== "missing" && problem.kind !== "empty" && (
          <Button variant="light" onClick={make.make}>
            {t("movieEditor.export.retry")}
          </Button>
        )}
      </Group>
    </>
  );
}

export function ExportCard({ make }: Readonly<{ make: MakeMovie }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const layout = useEditorLayout();
  const navigate = useNavigate();
  const { exported, problem } = make;
  if (make.hidden) return null;
  const first = editor.document.clips[0];
  const cover = first === undefined ? undefined : editor.media[first.photo_id];
  const done = exported.state === "done" && exported.photo_id !== null && !make.active;
  const failed = (exported.state === "failed" || exported.state === "cancelled") && !make.active;
  const progress = make.preparing ? 0 : Math.round(exported.progress);
  return (
    <FloatingCard className={classes.card} data-layout={layout} role="status" aria-live="polite">
      {problem !== null ? (
        <ProblemBody problem={problem} make={make} />
      ) : (
        <>
          <Group gap="sm" wrap="nowrap">
            {cover !== undefined && <img className={classes.cover} src={pictureUrlOf(cover)} alt="" />}
            <div className={classes.grow}>
              <Text fw={600} size={layout === "phone" ? "lg" : "sm"}>
                {done
                  ? t("movieEditor.export.done")
                  : failed
                    ? t("movieEditor.export.failed")
                    : t("movieEditor.export.making")}
              </Text>
              {failed && exported.state === "failed" && exported.error !== null && exported.error !== "" && (
                <Text size="xs" c="dimmed" mt={4}>
                  {exported.error}
                </Text>
              )}
            </div>
            {(done || failed) && (
              <CloseButton
                size={layout === "phone" ? 44 : "md"}
                aria-label={t("movieEditor.export.close")}
                onClick={make.hide}
                className={classes.close}
              />
            )}
            {!done && !failed && (
              <Text fw={700} size={layout === "phone" ? "xl" : "lg"} className={classes.percent}>
                {progress}%
              </Text>
            )}
          </Group>
          {!done && !failed && (
            <Progress value={progress} mt="sm" size="sm" aria-label={t("movieEditor.export.making")} />
          )}
          <Group justify={failed ? "flex-end" : "space-between"} mt="sm" gap="xs" grow={layout === "phone"}>
            {done && exported.image_hash !== null ? (
              <>
                <Button
                  component="a"
                  href={mediaUrl.video(exported.image_hash)}
                  download
                  variant="default"
                  leftSection={<IconDownload size={16} />}
                >
                  {t("movieEditor.export.download")}
                </Button>
                <Button
                  leftSection={<IconPlayerPlay size={16} />}
                  onClick={() => void navigate({ to: "/photo/$id", params: { id: exported.photo_id ?? "" } })}
                >
                  {t("movieEditor.export.open")}
                </Button>
              </>
            ) : failed ? (
              <Button variant="light" onClick={make.make}>
                {t("movieEditor.export.retry")}
              </Button>
            ) : (
              <>
                <Button
                  variant={layout === "phone" ? "default" : "subtle"}
                  color="gray"
                  onClick={make.cancel}
                  disabled={make.preparing}
                >
                  {t("movieEditor.export.cancel")}
                </Button>
                <Button variant={layout === "phone" ? "filled" : "default"} onClick={make.hide}>
                  {layout === "phone" ? t("movieEditor.export.keepEditing") : t("movieEditor.export.hide")}
                </Button>
              </>
            )}
          </Group>
        </>
      )}
    </FloatingCard>
  );
}
