import { ActionIcon, Button, Checkbox, Loader, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconCheck as Check, IconRestore as Restore } from "@tabler/icons-react";
import cx from "clsx";
import React from "react";
import { useTranslation } from "react-i18next";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { ConfirmModal } from "../modals/ConfirmModal";
import { canConfirmFace, canRestoreAll } from "./faceActionRules";
import type { FacesTab } from "./facesTab";
import classes from "./HeaderComponent.module.css";
import type { GroupLoad } from "./hooks/useGroupLoads";
import { isLoadedFace } from "./hooks/useVirtualizedGrid";
import { isSharedName } from "./sharedNameGroups";

export const CONFIRM_ALL_ASK_ABOVE = 100;

type Props = Readonly<{
  cell: CompletePersonFace;
  tab: FacesTab;
  name: string;
  compact: boolean;
  selectCount: number;
  loading: GroupLoad | undefined;
  checked: boolean;
  indeterminate: boolean;
  checkShown: boolean;
  onToggleSelect: () => void;
  onConfirmAll: (() => void) | undefined;
  onRejectAll: (() => void) | undefined;
  onRestoreAll: () => void;
  tabIndex?: number;
}>;

const ANSWER_PARTS = { section: classes.answerIcon };

const showsFaces = (cell: CompletePersonFace) => cell.faces.some(isLoadedFace);

function ConfirmAll({ cell, name, compact, loading, onConfirmAll, tabIndex }: Props & { onConfirmAll: () => void }) {
  const { t } = useTranslation();
  const [asking, ask] = useDisclosure(false);
  const count = cell.faces.length;
  const shared = isSharedName(cell);
  const label = t(shared ? "facesdashboard.sharedname.yesall" : "facesdashboard.confirmallas", { count, name });
  const text = compact ? t("facesdashboard.count", { count }) : t("facesdashboard.confirmallcount", { count });
  const waiting = shared && !showsFaces(cell);
  const confirm = () => (count > CONFIRM_ALL_ASK_ABOVE ? ask.open() : onConfirmAll());
  return (
    <>
      <Button
        variant="outline"
        color="green"
        radius="xl"
        size="compact-sm"
        leftSection={<Check size={14} />}
        aria-label={label}
        loading={loading === "confirm"}
        tabIndex={tabIndex}
        disabled={waiting}
        data-answer="yes"
        onClick={confirm}
        className={cx(classes.groupButton, classes.confirmAll, shared && classes.answer)}
        classNames={shared ? ANSWER_PARTS : undefined}
      >
        {shared ? t("facesdashboard.sharedname.yes") : text}
      </Button>
      <ConfirmModal
        opened={asking}
        onClose={ask.close}
        onConfirm={() => {
          ask.close();
          onConfirmAll();
        }}
        title={t("confirmdialog.confirmall.title", { count, name })}
        message={t("confirmdialog.confirmall.message", { count, name })}
        confirmLabel={t("confirmdialog.confirmall.confirm", { count })}
        confirmColor="green"
      />
    </>
  );
}

function RejectAll({ cell, name, loading, onRejectAll, tabIndex }: Props) {
  const { t } = useTranslation();
  return (
    <Button
      variant="default"
      radius="xl"
      size="compact-sm"
      aria-label={t("facesdashboard.sharedname.noall", { count: cell.faces.length, name })}
      loading={loading === "reject"}
      tabIndex={tabIndex}
      disabled={!showsFaces(cell)}
      onClick={onRejectAll}
      className={cx(classes.groupButton, classes.rejectAll, classes.answer)}
    >
      {t("facesdashboard.sharedname.no")}
    </Button>
  );
}

export function GroupActions(props: Props) {
  const { t } = useTranslation();
  const { cell, tab, name, compact, selectCount, loading, checked, indeterminate, checkShown } = props;
  const { onToggleSelect, onConfirmAll, onRestoreAll, tabIndex } = props;
  return (
    <>
      {(loading === "select" || loading === "name") && (
        <Loader size="xs" role="status" aria-label={t("facesdashboard.loadingfacesof", { name })} />
      )}
      <Checkbox
        size="xs"
        className={classes.groupCheck}
        classNames={{ label: classes.groupCheckLabel }}
        data-shown={checkShown || !compact || undefined}
        checked={checked}
        indeterminate={indeterminate}
        aria-busy={loading === "select" || undefined}
        tabIndex={tabIndex}
        onChange={onToggleSelect}
        label={compact ? undefined : t("facesdashboard.selectall", { count: selectCount })}
        aria-label={t("facesdashboard.selectallof", { count: selectCount, name })}
      />
      {onConfirmAll && canConfirmFace(tab, cell) && <ConfirmAll {...props} onConfirmAll={onConfirmAll} />}
      {isSharedName(cell) && <RejectAll {...props} />}
      {canRestoreAll(tab, cell) && (
        <Tooltip label={t("facesdashboard.restoreall", { name })}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t("facesdashboard.restoreall", { name })}
            tabIndex={tabIndex}
            onClick={onRestoreAll}
          >
            <Restore size={16} />
          </ActionIcon>
        </Tooltip>
      )}
    </>
  );
}
