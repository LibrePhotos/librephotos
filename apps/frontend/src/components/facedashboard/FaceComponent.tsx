import { Avatar, Box, Flex, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconPlayerPlayFilled, IconUser as User } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React, { memo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { formatVideoTime } from "../../util/dateUtils";
import type { FaceActionHandlers } from "./faceActionRules";
import { bottomButtonsWidth, FaceActions } from "./FaceActions";
import classes from "./FaceComponent.module.css";
import type { FacesTab } from "./facesTab";
import { FaceTooltip } from "./FaceTooltip";
import { groupName } from "./groupName";
import type { FaceCell } from "./hooks/useVirtualizedGrid";
import { faceImageUrl } from "./personCover";
import { isSharedName } from "./sharedNameGroups";

type Props = Readonly<{
  cell: FaceCell;
  /** The person or cluster whose group the face is shown in. */
  group: CompletePersonFace | undefined;
  tab: FacesTab;
  actions: FaceActionHandlers;
  /** An action on this face was sent: it is dimmed until the refreshed list drops it. */
  pending: boolean;
  isScrollingFast: boolean;
  selectMode: boolean;
  /** The face's square cell (faceGridRows.ts); a selected face draws in inside it. */
  faceSize: number;
  isSelected: boolean;
  handleClick: (e: React.MouseEvent, cell: FaceCell) => void;
  handleShowClick: (e: React.MouseEvent, cell: FaceCell) => void;
  onKey: FaceKeyHandler;
}>;

export type FaceKeyHandler = (
  event: React.KeyboardEvent<HTMLElement>,
  face: FaceCell,
  group: CompletePersonFace | undefined
) => void;

const FACE_RADIUS = 12;
const SELECTED_INSET = 6;
export const UNSURE_PROBABILITY = 0.8;
export const FACE_KEYS_HINT_ID = "faces-keys-hint";
export const FACE_SELECT_HINT_ID = "faces-select-hint";
const FACE_HINT_IDS = `${FACE_KEYS_HINT_ID} ${FACE_SELECT_HINT_ID}`;
const CORNER_INSET = 6;
const BADGE_ROOM = 4;

export function badgeCrowdsButtons(time: string, faceSize: number, buttonsWidth: number): boolean {
  if (buttonsWidth === 0) return false;
  const digits = time.replaceAll(/\D/g, "").length;
  const colons = time.length - digits;
  const width = 20 + digits * 6.2 + colons * 3;
  return CORNER_INSET + width + BADGE_ROOM > faceSize - CORNER_INSET - buttonsWidth;
}

export const calculateProbabiltyColor = (labelProbability: number) => {
  if (labelProbability > 0.9) return "green";
  if (labelProbability > 0.7) return "orange";
  return "red";
};

/** The face button's name; a face from a later video frame says where in the video it is (#2762). */
function faceLabel(t: TFunction, cell: FaceCell, name: string): string {
  if (typeof cell.video_time === "number") {
    return t("facesdashboard.faceinvideo", { name, time: formatVideoTime(cell.video_time) });
  }
  return t(cell.image ? "facesdashboard.facein" : "facesdashboard.faceinnothumbnail", { name });
}

/** A face's group as the face shows it: its name, and its kind for the actions (faceActionRules). */
const sameGroup = (a: CompletePersonFace | undefined, b: CompletePersonFace | undefined) =>
  a === b || (a !== undefined && b !== undefined && a.id === b.id && a.name === b.name && a.kind === b.kind);

/**
 * Whether a face can skip drawing again. Its group is a new object whenever one of the group's
 * faces changes (an edit, a page landing), which would draw every face on screen again; the face
 * only shows the group's name and kind. Every other prop is compared as React.memo would.
 */
function sameFaceProps(prev: Props, next: Props): boolean {
  return (
    prev.cell === next.cell &&
    sameGroup(prev.group, next.group) &&
    prev.tab === next.tab &&
    prev.actions === next.actions &&
    prev.pending === next.pending &&
    prev.isScrollingFast === next.isScrollingFast &&
    prev.selectMode === next.selectMode &&
    prev.faceSize === next.faceSize &&
    prev.isSelected === next.isSelected &&
    prev.handleClick === next.handleClick &&
    prev.handleShowClick === next.handleShowClick &&
    prev.onKey === next.onKey
  );
}

export const FaceComponent = memo(FaceComponentView, sameFaceProps);

function FaceComponentView({
  cell,
  group,
  tab,
  actions,
  pending,
  isScrollingFast,
  selectMode,
  faceSize,
  isSelected,
  handleClick,
  handleShowClick,
  onKey,
}: Props) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [menuOpened, menu] = useDisclosure(false);
  const faceButton = useRef<HTMLButtonElement>(null);
  const changeMenu = (opened: boolean) => {
    if (opened) {
      menu.open();
      return;
    }
    menu.close();
    faceButton.current?.focus();
  };
  const entrySize = faceSize - (isSelected ? 2 * SELECTED_INSET : 0);
  const suggestedByName = group !== undefined && isSharedName(group);
  const probability = suggestedByName ? null : (cell.person_label_probability ?? 0);
  const unsure = tab === "inferred" && probability !== null && probability <= UNSURE_PROBABILITY;

  if (isScrollingFast) {
    return <Avatar radius={FACE_RADIUS} src="/thumbnail_placeholder.png" size={entrySize} />;
  }

  return (
    <Box
      className={classes.box}
      onPointerEnter={event => setHovered(event.pointerType !== "touch")}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)))
          setFocused(false);
      }}
      onKeyDown={event => {
        if (event.target instanceof Node && event.currentTarget.contains(event.target)) onKey(event, cell, group);
      }}
      data-selected={isSelected}
      data-pending={pending || undefined}
      data-unsure={unsure || undefined}
      data-menu-open={menuOpened || undefined}
      data-naming={(tab === "unknown" && !selectMode) || undefined}
      w="100%"
      h="100%"
    >
      <div className={classes.face}>
        <FaceTooltip probability={probability} timestamp={cell.timestamp} position="bottom">
          <UnstyledButton
            ref={faceButton}
            className={classes.faceButton}
            data-focus-key="face"
            data-face-id={cell.id}
            aria-keyshortcuts="C X P Enter Space"
            aria-describedby={FACE_HINT_IDS}
            aria-label={faceLabel(t, cell, groupName(t, group ?? { name: cell.person_name ?? "" }))}
            aria-pressed={isSelected}
            onClick={e => handleClick(e, cell)}
            onContextMenu={e => {
              if (tab === "deleted") return;
              e.preventDefault();
              if (window.matchMedia("(hover: none)").matches) handleClick(e, cell);
              else menu.open();
            }}
          >
            {cell.image ? (
              <Avatar radius={FACE_RADIUS} src={faceImageUrl(cell.image)} size={entrySize} />
            ) : (
              <Flex className={classes.noThumbnail} align="center" justify="center" w={entrySize} h={entrySize}>
                <User size={40} stroke={1.5} />
              </Flex>
            )}
          </UnstyledButton>
        </FaceTooltip>
        {typeof cell.video_time === "number" && (
          <VideoTime
            seconds={cell.video_time}
            faceSize={entrySize}
            buttonsWidth={bottomButtonsWidth(tab, group, selectMode)}
          />
        )}
        {group && (
          <FaceActions
            face={cell}
            group={group}
            tab={tab}
            actions={actions}
            onShowPhoto={handleShowClick}
            selectMode={selectMode}
            isSelected={isSelected}
            pending={pending}
            shown={hovered || focused || menuOpened}
            menuOpened={menuOpened}
            onMenuChange={changeMenu}
          />
        )}
      </div>
    </Box>
  );
}

function VideoTime({
  seconds,
  faceSize,
  buttonsWidth,
}: Readonly<{ seconds: number; faceSize: number; buttonsWidth: number }>) {
  const time = formatVideoTime(seconds);
  return (
    <span
      className={classes.videoTime}
      aria-hidden="true"
      data-compact={badgeCrowdsButtons(time, faceSize, buttonsWidth) || undefined}
    >
      <IconPlayerPlayFilled size={10} />
      <span className={classes.videoTimeText}>{time}</span>
    </span>
  );
}
