import { Button, Group, Stack, Text, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconCheck as Check,
  IconRestore as Restore,
  IconTag as Tag,
  IconTrash as Trash,
  IconUserOff as UserOff,
  IconX as X,
  IconZoomIn as ZoomIn,
} from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { ICON_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { FloatingCard } from "../common/surfaces/FloatingCard";
import { toolbarLook } from "../common/toolbarLook";
import { ConfirmModal } from "../modals/ConfirmModal";
import type { ConfirmPlan } from "./confirmPlan";
import type { FaceAnswers } from "./faceActionRules";
import { answerLabels } from "./faceAnswerLabels";
import type { FacesTab } from "./facesTab";
import classes from "./SelectionToolbar.module.css";

export type SingleFace = Readonly<{ answers: FaceAnswers; showPhoto: () => void }>;

type SelectionActions = Readonly<{
  clear: () => void;
  confirm: () => void;
  reject: () => void;
  name: () => void;
  remove: () => void;
  restore: () => void;
}>;

type Props = Readonly<{
  tab: FacesTab;
  count: number;
  plan: ConfirmPlan;
  docked: boolean;
  single: SingleFace | null;
  actions: SelectionActions;
}>;

function splitText(t: TFunction, plan: ConfirmPlan, language: string): string {
  const parts = plan.people.map(person =>
    t("facesdashboard.confirmsplit", { count: person.faceIds.length, name: person.name })
  );
  return new Intl.ListFormat(language, { type: "unit", style: "short" }).format(parts);
}

function ConfirmButton({
  plan,
  docked,
  single,
  onConfirm,
}: Readonly<{
  plan: ConfirmPlan;
  docked: boolean;
  single: SingleFace | null;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  if (plan.confirmable === 0) return null;
  const singleLabel = single && answerLabels(t, single.answers).confirm;
  const label = singleLabel ?? t("facesdashboard.confirmselected", { count: plan.confirmable });
  const split = splitText(t, plan, locale);
  const button = (
    <Button
      color="green"
      h={docked ? 44 : TOOLBAR_CONTROL_HEIGHT}
      radius="xl"
      leftSection={<Check size={ICON_SIZE.toolbar} />}
      aria-label={singleLabel ? label : `${label}: ${split}`}
      data-wide={docked || undefined}
      onClick={onConfirm}
    >
      {label}
    </Button>
  );
  return docked ? button : <Tooltip label={split}>{button}</Tooltip>;
}

function SelectionButtons({ tab, count, plan, docked, single, actions, onDelete }: Props & { onDelete: () => void }) {
  const { t } = useTranslation();
  const look = { ...toolbarLook(), h: docked ? 44 : TOOLBAR_CONTROL_HEIGHT };
  if (tab === "deleted") {
    return (
      <Tooltip label={t("facesdashboard.restoreexplanation")}>
        <Button {...look} leftSection={<Restore size={ICON_SIZE.toolbar} />} onClick={actions.restore}>
          {t("facesdashboard.restoreselected", { count })}
        </Button>
      </Tooltip>
    );
  }
  const singleReject = single && answerLabels(t, single.answers).reject;
  return (
    <>
      <ConfirmButton plan={plan} docked={docked} single={single} onConfirm={actions.confirm} />
      {tab !== "unknown" && (
        <Button
          {...look}
          leftSection={<UserOff size={ICON_SIZE.toolbar} />}
          aria-label={singleReject ?? t("facesdashboard.rejectselected", { group: t("settings.unknown") })}
          onClick={actions.reject}
        >
          {singleReject ?? t("facesdashboard.notthisperson")}
        </Button>
      )}
      <Button {...look} leftSection={<Tag size={ICON_SIZE.toolbar} />} onClick={actions.name}>
        {t("facesdashboard.labelas")}
      </Button>
      {single && (
        <Button {...look} leftSection={<ZoomIn size={ICON_SIZE.toolbar} />} onClick={single.showPhoto}>
          {t("facesdashboard.showphoto")}
        </Button>
      )}
      <Button
        variant="subtle"
        color="red"
        h={look.h}
        leftSection={<Trash size={ICON_SIZE.toolbar} />}
        aria-label={t("facesdashboard.explanationdeleting")}
        onClick={onDelete}
      >
        {t("delete")}
      </Button>
    </>
  );
}

export function SelectionToolbar(props: Props) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const { count, plan, docked, actions } = props;
  const [deleteOpened, deleteDialog] = useDisclosure(false);
  const clear = (
    <Button
      {...toolbarLook(true)}
      h={docked ? 44 : TOOLBAR_CONTROL_HEIGHT}
      leftSection={<X size={ICON_SIZE.inline} />}
      onClick={actions.clear}
      className={classes.count}
    >
      {t("selectionbar.count", { count })}
    </Button>
  );
  const buttons = <SelectionButtons {...props} onDelete={deleteDialog.open} />;
  const withoutName = plan.withoutName > 0 && props.tab === "inferred" && (
    <Text size="sm" c="dimmed" role="status">
      {t("facesdashboard.withoutname", { count: plan.withoutName })}
    </Text>
  );
  return (
    <>
      {docked ? (
        <FloatingCard className={classes.docked} p="xs" role="toolbar" aria-label={t("facesdashboard.selectiontools")}>
          <Stack gap={4}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              {clear}
              {plan.confirmable > 0 && !props.single && (
                <Text size="sm" c="dimmed" truncate>
                  {splitText(t, plan, locale)}
                </Text>
              )}
            </Group>
            {withoutName}
            <div className={classes.dockedButtons}>{buttons}</div>
          </Stack>
        </FloatingCard>
      ) : (
        <Group gap={4} className={classes.inline} role="toolbar" aria-label={t("facesdashboard.selectiontools")}>
          {clear}
          {buttons}
          {withoutName}
        </Group>
      )}
      <ConfirmModal
        opened={deleteOpened}
        onClose={deleteDialog.close}
        onConfirm={() => {
          actions.remove();
          deleteDialog.close();
        }}
        title={t("confirmdialog.deletefaces.title", { count })}
        message={`${t("confirmdialog.deletefaces.message", { count })} ${t("confirmdialog.deletefaces.restorable", {
          count,
        })}`}
        confirmLabel={t("confirmdialog.deletefaces.confirm", { count })}
      />
    </>
  );
}
