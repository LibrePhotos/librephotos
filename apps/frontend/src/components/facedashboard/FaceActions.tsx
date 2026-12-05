import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import {
  IconCheck as Check,
  IconDotsVertical as DotsVertical,
  IconPhoto as Photo,
  IconRestore as Restore,
  IconTag as Tag,
  IconTrash as Trash,
  IconX as X,
  IconZoomIn as ZoomIn,
} from "@tabler/icons-react";
import cx from "clsx";
import React from "react";
import { useTranslation } from "react-i18next";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { answersFor } from "./faceActionRules";
import type { FaceActionHandlers, FaceAnswers } from "./faceActionRules";
import { answerLabels } from "./faceAnswerLabels";
import classes from "./FaceComponent.module.css";
import type { FacesTab } from "./facesTab";
import { groupName } from "./groupName";
import type { FaceCell } from "./hooks/useVirtualizedGrid";

type Props = Readonly<{
  face: FaceCell;
  group: CompletePersonFace;
  tab: FacesTab;
  actions: FaceActionHandlers;
  onShowPhoto: (e: React.MouseEvent, face: FaceCell) => void;
  selectMode: boolean;
  isSelected: boolean;
  pending: boolean;
  shown: boolean;
  menuOpened: boolean;
  onMenuChange: (opened: boolean) => void;
}>;

const FACE_BUTTON_SIZE = 24;
const ANSWER_BUTTON_SIZE = 28;
const ANSWER_GAP = 6;

export function bottomButtonsWidth(tab: FacesTab, group: CompletePersonFace | undefined, selectMode: boolean): number {
  if (group === undefined || selectMode) return 0;
  if (tab === "unknown") return FACE_BUTTON_SIZE;
  const answers = answersFor(tab, group);
  const count = [answers.restore, answers.reject !== null, answers.confirmAs !== null].filter(Boolean).length;
  return count * ANSWER_BUTTON_SIZE + Math.max(0, count - 1) * ANSWER_GAP;
}

type ButtonProps = Readonly<{
  label: string;
  hint?: string;
  focusKey: string;
  className: string | undefined;
  pending: boolean;
  size?: number;
  onClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}>;

function FaceButton({
  label,
  hint,
  focusKey,
  className,
  pending,
  size = FACE_BUTTON_SIZE,
  onClick,
  children,
}: ButtonProps) {
  return (
    <Tooltip label={hint ? `${label} (${hint})` : label} withArrow>
      <ActionIcon
        className={cx(classes.action, className)}
        variant="transparent"
        radius="xl"
        size={size}
        data-disabled={pending || undefined}
        aria-disabled={pending}
        data-focus-key={focusKey}
        aria-label={label}
        aria-keyshortcuts={hint}
        onClick={e => {
          if (!pending) onClick(e);
        }}
      >
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

function FaceMenu({ face, group, actions, onShowPhoto, pending, menuOpened, onMenuChange }: Props) {
  const { t } = useTranslation();
  return (
    <Menu
      opened={menuOpened}
      onChange={opened => onMenuChange(opened && !pending)}
      position="bottom-start"
      withinPortal
    >
      <Menu.Target>
        <ActionIcon
          className={cx(classes.action, classes.menuButton)}
          variant="transparent"
          radius="xl"
          size={FACE_BUTTON_SIZE}
          data-disabled={pending || undefined}
          aria-disabled={pending}
          data-focus-key="menu"
          aria-label={t("facesdashboard.faceactions", { name: groupName(t, group) })}
        >
          <DotsVertical size={14} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<Tag size={14} />} onClick={() => actions.labelAs(face)}>
          {t("facesdashboard.labelas")}
        </Menu.Item>
        <Menu.Item leftSection={<Photo size={14} />} onClick={e => onShowPhoto(e, face)}>
          {t("facesdashboard.showphoto")}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<Trash size={14} />} onClick={() => actions.remove(face)}>
          {t("facesdashboard.deleteface")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function AnswerButtons({ face, actions, pending, answers }: Props & { answers: FaceAnswers }) {
  const { t } = useTranslation();
  const labels = answerLabels(t, answers);
  const common = { pending, className: undefined, size: ANSWER_BUTTON_SIZE };
  return (
    <div className={classes.answers}>
      {labels.restore && (
        <FaceButton {...common} label={labels.restore} focusKey="restore" onClick={() => actions.restore(face)}>
          <Restore size={16} />
        </FaceButton>
      )}
      {labels.reject && (
        <FaceButton
          {...common}
          className={classes.reject}
          label={labels.reject}
          hint="X"
          focusKey="reject"
          onClick={() => actions.rejectMatch(face)}
        >
          <X size={16} stroke={2.25} />
        </FaceButton>
      )}
      {labels.confirm && answers.confirmAs !== null && (
        <FaceButton
          {...common}
          label={labels.confirm}
          hint="C"
          className={classes.confirm}
          focusKey="confirm"
          onClick={() => actions.confirm(face, answers.confirmAs ?? "")}
        >
          <Check size={18} stroke={2.5} />
        </FaceButton>
      )}
    </div>
  );
}

export function FaceActions(props: Props) {
  const { t } = useTranslation();
  const { face, group, tab, actions, onShowPhoto, selectMode, isSelected, pending, shown, menuOpened } = props;
  const answers = answersFor(tab, group);
  const naming = !selectMode && tab === "unknown";
  const withMenu = !selectMode && tab !== "deleted" && (shown || menuOpened);
  return (
    <>
      {isSelected && (
        <span className={classes.tick} aria-hidden>
          <Check size={14} stroke={3} />
        </span>
      )}
      {withMenu && <FaceMenu {...props} />}
      {(shown || isSelected) && (
        <FaceButton
          label={t("facesdashboard.showphoto")}
          hint="P"
          focusKey="show"
          className={classes.showButton}
          pending={false}
          onClick={e => onShowPhoto(e, face)}
        >
          <ZoomIn size={14} />
        </FaceButton>
      )}
      {shown && !selectMode && !naming && <AnswerButtons {...props} answers={answers} />}
      {naming && (
        <FaceButton
          label={t("facesdashboard.labelas")}
          focusKey="name"
          className={classes.nameButton}
          pending={pending}
          onClick={() => actions.labelAs(face)}
        >
          <Tag size={14} />
        </FaceButton>
      )}
    </>
  );
}
