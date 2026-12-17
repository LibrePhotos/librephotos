import { modShortcut } from "@librephotos/photo-editor/shell/editorHotkeys";
import { ActionIcon, Button, Text, Tooltip } from "@mantine/core";
import { IconArrowBackUp, IconArrowForwardUp, IconArrowLeft, IconHistory, IconMovie, IconX } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "../../lightbox/LightboxToolbarButton";
import classes from "./TrimEditor.module.css";

export type TrimTopBarProps = Readonly<{
  fileName: string;
  length: string;
  compact: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  trimmed: boolean;
  onRevert: () => void;
  onNewMovie: () => void;
  newMoviePending: boolean;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}>;

const PHONE_TARGET = 44;

function BarButton({
  label,
  reason,
  onClick,
  size = TOOLBAR_BUTTON.size,
  children,
}: Readonly<{
  label: string;
  reason?: string | false;
  onClick: () => void;
  size?: number;
  children: React.ReactNode;
}>) {
  return (
    <DisabledReason reason={reason} label={label} position="bottom">
      <ActionIcon {...TOOLBAR_BUTTON} size={size} aria-label={label} onClick={onClick}>
        {children}
      </ActionIcon>
    </DisabledReason>
  );
}

export function TrimTopBar(props: TrimTopBarProps) {
  const { t } = useTranslation();
  const { compact } = props;
  const closeLabel = t("editor.close");
  const save = (
    <DisabledReason reason={!props.dirty && t("editor.nothingToSave")} position="bottom">
      <Button
        size="compact-md"
        h={compact ? PHONE_TARGET : undefined}
        radius="xl"
        px="md"
        loading={props.saving}
        onClick={props.onSave}
      >
        {t("editor.save")}
      </Button>
    </DisabledReason>
  );
  const revert = props.trimmed && (
    <BarButton label={t("trim.revert")} size={PHONE_TARGET} onClick={props.onRevert}>
      <IconHistory size={TOOLBAR_ICON_SIZE} />
    </BarButton>
  );
  const newMovie = compact ? (
    <BarButton label={t("movies.new")} size={PHONE_TARGET} onClick={props.onNewMovie}>
      <IconMovie size={TOOLBAR_ICON_SIZE} />
    </BarButton>
  ) : (
    <Button
      variant="subtle"
      color="gray"
      radius="xl"
      leftSection={<IconMovie size={18} />}
      loading={props.newMoviePending}
      onClick={props.onNewMovie}
    >
      {t("movies.new")}
    </Button>
  );
  return (
    <header className={classes.bar} data-compact={compact || undefined}>
      <Tooltip label={closeLabel} position="bottom">
        <ActionIcon
          {...TOOLBAR_BUTTON}
          size={compact ? PHONE_TARGET : TOOLBAR_BUTTON.size}
          aria-label={closeLabel}
          onClick={props.onClose}
        >
          {compact ? <IconX size={TOOLBAR_ICON_SIZE} /> : <IconArrowLeft size={TOOLBAR_ICON_SIZE} />}
        </ActionIcon>
      </Tooltip>
      {!compact && (
        <div className={classes.title}>
          <Text size="sm" fw={600} truncate title={props.fileName}>
            {props.fileName}
          </Text>
          <Text size="xs" c="dimmed" className={classes.numbers}>
            {props.length}
          </Text>
        </div>
      )}
      <div className={classes.actions}>
        {!compact && (
          <>
            <BarButton
              label={t("editor.undo", { shortcut: modShortcut("Z") })}
              reason={!props.canUndo && t("editor.nothingToUndo")}
              onClick={props.onUndo}
            >
              <IconArrowBackUp size={TOOLBAR_ICON_SIZE} />
            </BarButton>
            <BarButton
              label={t("editor.redo", { shortcut: modShortcut("Shift+Z") })}
              reason={!props.canRedo && t("editor.nothingToRedo")}
              onClick={props.onRedo}
            >
              <IconArrowForwardUp size={TOOLBAR_ICON_SIZE} />
            </BarButton>
            <span className={classes.divider} />
          </>
        )}
        {compact ? (
          <div className={classes.pill}>
            {revert}
            {newMovie}
          </div>
        ) : (
          <>
            {props.trimmed && (
              <Button
                variant="subtle"
                color="gray"
                radius="xl"
                leftSection={<IconHistory size={18} />}
                onClick={props.onRevert}
              >
                {t("trim.revertShort")}
              </Button>
            )}
            {newMovie}
          </>
        )}
        {save}
      </div>
    </header>
  );
}
