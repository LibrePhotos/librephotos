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
  onRestoreAll: () => void;
  tabIndex?: number;
}>;

function ConfirmAll({ cell, name, compact, loading, onConfirmAll, tabIndex }: Props & { onConfirmAll: () => void }) {
  const { t } = useTranslation();
  const [asking, ask] = useDisclosure(false);
  const count = cell.faces.length;
  const label = t("facesdashboard.confirmallas", { count, name });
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
        onClick={confirm}
        className={cx(classes.groupButton, classes.confirmAll)}
      >
        {compact ? t("facesdashboard.count", { count }) : t("facesdashboard.confirmallcount", { count })}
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

export function GroupActions(props: Props) {
  const { t } = useTranslation();
  const { cell, tab, name, compact, selectCount, loading, checked, indeterminate, checkShown } = props;
  const { onToggleSelect, onConfirmAll, onRestoreAll, tabIndex } = props;
  return (
    <>
      {loading === "select" && (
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
