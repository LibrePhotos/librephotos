import { UNKNOWN_PERSON_NAME, type PhotoPerson } from "@librephotos/api-client";
import { ActionIcon, Avatar, Badge, Group, Menu, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconCheck,
  IconDotsVertical,
  IconEdit,
  IconTrash,
  IconUserCheck,
  IconUserOff,
  IconUserQuestion,
  IconX,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteFacesMutation, useSetFacesPersonLabelMutation } from "../../api_client/faces";
import { serverAddress } from "../../api_client/urls";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { ICON_SIZE } from "../../uiConstants";
import { formatPercent } from "../../util/formatCount";
import { ageNote, type Age } from "../album/personAge";
import { calculateProbabiltyColor } from "../facedashboard/FaceComponent";
import { unnamedPersonName } from "../facedashboard/groupName";
import { ConfirmModal } from "../modals/ConfirmModal";
import type { FaceLocationType } from "./lightbox.types";
import classes from "./Sidebar.module.css";
import { VideoTimeButton } from "./VideoTimeButton";

type Props = {
  /** One face on the photo, as the photo detail lists it. */
  person: PhotoPerson;
  isPublic: boolean;
  setFaceLocation: (location: FaceLocationType) => void;
  onPersonEdit: (faceId: number, faceUrl: string) => void;
  notThisPerson: (faceId: number) => void;
  /** Found by the Detect faces again just run on this photo (#1117). */
  isNew?: boolean;
  age?: Age | null;
};

type FaceActionsProps = Readonly<{
  person: PhotoPerson;
  isUnnamed: boolean;
  isClusterLabel: boolean;
  onConfirm: () => void;
  onRename: () => void;
  onNotThisPerson: () => void;
  onDelete: () => void;
}>;

/**
 * Confirm the guess, name or rename, not this person, delete: what the owner can do with a face, in
 * its ⋮ menu, each item saying what it does.
 */
function FaceActionsMenu({
  person,
  isUnnamed,
  isClusterLabel,
  onConfirm,
  onRename,
  onNotThisPerson,
  onDelete,
}: FaceActionsProps) {
  const { t } = useTranslation();
  return (
    // In the panel, not a portal: it stays in the viewer's dark scope.
    <Menu position="bottom-end" withinPortal={false} width={220}>
      <Menu.Target>
        <ActionIcon
          variant="transparent"
          size="sm"
          radius="xl"
          className={classes.faceMenuButton}
          aria-label={
            isUnnamed
              ? t("lightbox.sidebar.faceactionsunnamed")
              : t("lightbox.sidebar.faceactions", { name: shownName(t, person) })
          }
        >
          <IconDotsVertical size={FACE_ACTION_ICON} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {!isUnnamed && !isClusterLabel && person.type !== "user" && (
          <Menu.Item leftSection={<IconUserCheck size={ICON_SIZE.menu} />} onClick={onConfirm}>
            {t("facesdashboard.confirmface", { name: person.name })}
          </Menu.Item>
        )}
        <Menu.Item
          leftSection={isUnnamed ? <IconUserQuestion size={ICON_SIZE.menu} /> : <IconEdit size={ICON_SIZE.menu} />}
          onClick={onRename}
        >
          {isUnnamed ? t("lightbox.sidebar.nameface") : t("facesdashboard.labelas")}
        </Menu.Item>
        {!isUnnamed && (
          <Menu.Item leftSection={<IconUserOff size={ICON_SIZE.menu} />} onClick={onNotThisPerson}>
            {isClusterLabel
              ? t("facesdashboard.movetogroup", { group: t("settings.unknown") })
              : t("facesdashboard.notperson", { name: person.name })}
          </Menu.Item>
        )}
        {person.type !== "user" && (
          <Menu.Item color="red" leftSection={<IconTrash size={ICON_SIZE.menu} />} onClick={onDelete}>
            {t("facesdashboard.deleteface")}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

const shownName = (t: TFunction, person: PhotoPerson) =>
  person.type === "cluster" ? unnamedPersonName(t, person.name) : person.name;

type DecideProps = Readonly<{
  name: string;
  onConfirm: () => void;
  onNotThisPerson: () => void;
}>;

function DecideButtons({ name, onConfirm, onNotThisPerson }: DecideProps) {
  const { t } = useTranslation();
  const confirmLabel = t("facesdashboard.confirmface", { name });
  const rejectLabel = t("facesdashboard.notperson", { name });
  return (
    <Group gap={6} wrap="nowrap" className={classes.faceDecide}>
      <Tooltip label={confirmLabel} withArrow position="bottom">
        <ActionIcon
          variant="default"
          size="sm"
          radius="xl"
          className={classes.faceConfirm}
          aria-label={confirmLabel}
          onClick={onConfirm}
        >
          <IconCheck size={FACE_ACTION_ICON} stroke={2.5} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={rejectLabel} withArrow position="bottom">
        <ActionIcon
          variant="default"
          size="sm"
          radius="xl"
          className={classes.faceReject}
          aria-label={rejectLabel}
          onClick={onNotThisPerson}
        >
          <IconX size={FACE_ACTION_ICON} stroke={2.5} />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}

const FACE_ACTION_ICON = 14;
/** The face crop: a rounded square, as Immich shows the faces of a photo. */
const FACE_SIZE = 64;

export function PersonDetail({
  person,
  isPublic,
  setFaceLocation,
  onPersonEdit,
  notThisPerson,
  isNew = false,
  age = null,
}: Props) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const { mutate: setFacesPersonLabel } = useSetFacesPersonLabelMutation();
  const { mutate: deleteFaces, isPending: isDeleting } = useDeleteFacesMutation();
  const [deleteOpened, { open: openDelete, close: closeDelete }] = useDisclosure(false);
  const navigate = useNavigate();

  // A face nobody has named yet, and that neither clustering nor classification
  // guessed a name for. It still belongs in this list -- it is the only place
  // where a face the algorithms gave up on can be named -- but it has no name to
  // show, no confidence to explain, and nothing to confirm or reject.
  const isUnnamed = !person.name;

  // A cluster row's label is the cluster's own name -- clustering calls every
  // unnamed cluster "Unknown 001" and so on -- not the name of whoever is in the
  // photo. Confirming it asks the backend for a *person* by that name, which is
  // not a person anyone has. The face dashboard has always hidden confirm for
  // CLUSTER and UNKNOWN kinds; this is the same row seen from the photo.
  const isClusterLabel = person.type === "cluster";

  const isSuggestion = person.type !== "user" && !isUnnamed;
  const canDecide = !isPublic && isSuggestion && !isClusterLabel;
  const confirm = () => setFacesPersonLabel({ faceIds: [person.face_id], personName: person.name });
  const answerKey = `${person.face_id}:${person.type}:${person.name}`;
  const [answeredKey, setAnsweredKey] = useState<string | null>(null);
  const answer = (personName: string) => {
    setAnsweredKey(answerKey);
    setFacesPersonLabel({ faceIds: [person.face_id], personName }, { onError: () => setAnsweredKey(null) });
  };

  const openPersonPicker = () => onPersonEdit(person.face_id, person.face_url);

  // The hook says "deleted" once the server confirmed; the dialog closes then too.
  const deleteFace = () => deleteFaces({ faceIds: [person.face_id] }, { onSuccess: closeDelete });

  const face = (
    <Avatar
      size={FACE_SIZE}
      radius={12}
      src={`${serverAddress}${person.face_url}`}
      alt=""
      classNames={{ image: classes.faceImage }}
    />
  );

  const confidenceDot = isSuggestion && (
    <Tooltip
      label={t("lightbox.sidebar.suggestionconfidence", { percent: formatPercent(person.probability, locale, 0) })}
      withArrow
      position="bottom"
    >
      <span
        className={classes.faceDot}
        data-confidence={calculateProbabiltyColor(person.probability)}
        aria-hidden="true"
      />
    </Tooltip>
  );

  const label = (
    <span className={classes.faceNameRow}>
      {confidenceDot}
      <Text
        component="span"
        className={classes.faceName}
        title={isUnnamed ? undefined : shownName(t, person)}
        c={isUnnamed ? "dimmed" : undefined}
        fs={isUnnamed ? "italic" : undefined}
      >
        {isUnnamed ? t("lightbox.sidebar.unnamedface") : shownName(t, person)}
      </Text>
    </span>
  );

  const ageLine = age && (
    <Text className={classes.faceName} c="dimmed">
      {ageNote(t, age)}
    </Text>
  );

  return (
    // One tile per face: the crop with its name under it, the actions in a ⋮ on the crop's corner
    // that shows on hover or focus (always on a touch screen).
    <div
      className={classes.faceTile}
      onMouseEnter={() => setFaceLocation(person.location)}
      onMouseLeave={() => setFaceLocation(null)}
    >
      {isPublic ? (
        // Search needs a login, so a public page's names are just labels, laid out like the button.
        <div className={classes.faceButton}>
          {face}
          {label}
          {ageLine}
        </div>
      ) : (
        <UnstyledButton
          className={classes.faceButton}
          // An unnamed face has no person album and no search term to navigate to,
          // so the whole tile is the affordance for naming it instead.
          onClick={() => {
            if (isUnnamed) {
              openPersonPicker();
            } else {
              void navigate({ to: `/search/${encodeURIComponent(person.name)}` });
            }
          }}
        >
          {face}
          {label}
          {ageLine}
        </UnstyledButton>
      )}
      {canDecide && answeredKey !== answerKey && (
        <DecideButtons
          name={person.name}
          onConfirm={() => answer(person.name)}
          onNotThisPerson={() => answer(UNKNOWN_PERSON_NAME)}
        />
      )}
      {isNew && (
        <Badge size="xs" color="green" variant="filled" className={classes.faceNew}>
          {t("lightbox.detectfaces.new")}
        </Badge>
      )}
      {typeof person.video_time === "number" && <VideoTimeButton seconds={person.video_time} name={person.name} />}
      {!isPublic && (
        // Neutral and quiet until the tile is pointed at: the faces and names are what the panel shows.
        <div className={classes.faceActions}>
          <FaceActionsMenu
            person={person}
            isUnnamed={isUnnamed}
            isClusterLabel={isClusterLabel}
            onConfirm={confirm}
            onRename={openPersonPicker}
            onNotThisPerson={() => notThisPerson(person.face_id)}
            onDelete={openDelete}
          />
        </div>
      )}
      <ConfirmModal
        opened={deleteOpened}
        onClose={closeDelete}
        onConfirm={deleteFace}
        loading={isDeleting}
        title={t("confirmdialog.deleteface.title")}
        // A deleted face can be restored from the Deleted tab of the Faces page (#127)
        message={`${
          isUnnamed || isClusterLabel
            ? t("confirmdialog.deleteface.messageunnamed")
            : t("confirmdialog.deleteface.message", { name: person.name })
        } ${t("confirmdialog.deleteface.restorable")}`}
        confirmLabel={t("confirmdialog.deleteface.confirm")}
      />
    </div>
  );
}
