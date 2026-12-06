import type { OfferedDrive, PhotoDrive } from "@librephotos/api-client";
import { Button, CloseButton, Group, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconDeviceUsb } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAcceptPhotoDriveMutation, useDismissPhotoDriveMutation } from "../../api_client/server";
import { FOOTER_HEIGHT, LEFT_MENU_WIDTH } from "../../uiConstants";
import { NoticeContent } from "../common/NoticeCard";
import { FloatingCard } from "../common/surfaces/FloatingCard";
import { PhotoFolderModal } from "../setup/PhotoFolderModal";
import classes from "./PhotoDriveCard.module.css";

type NoticeProps = Readonly<{ title: string; description: string; children: ReactNode }>;

function DriveNotice({ title, description, children }: NoticeProps) {
  const { t } = useTranslation();
  const dismiss = useDismissPhotoDriveMutation();
  return (
    <FloatingCard
      component="section"
      aria-label={title}
      pos="fixed"
      left={{ base: 8, sm: LEFT_MENU_WIDTH + 16 }}
      right={{ base: 8, sm: "auto" }}
      bottom={{ base: FOOTER_HEIGHT + 8, sm: 16 }}
      w={{ base: "auto", sm: 380 }}
      p="md"
      className={classes.card}
    >
      <NoticeContent
        tone="brand"
        icon={<IconDeviceUsb size={20} />}
        title={title}
        description={description}
        actions={
          <Tooltip label={t("photodrive.close")}>
            <CloseButton aria-label={t("photodrive.close")} onClick={() => dismiss.mutate()} />
          </Tooltip>
        }
      >
        <Group gap="xs">{children}</Group>
      </NoticeContent>
    </FloatingCard>
  );
}

function SwitchedNotice({ name }: Readonly<{ name: string }>) {
  const { t } = useTranslation();
  const [changing, dialog] = useDisclosure(false);
  return (
    <>
      <DriveNotice title={t("photodrive.switched", { name })} description={t("photodrive.switchedtext")}>
        <Button size="xs" variant="light" onClick={dialog.open}>
          {t("photodrive.change")}
        </Button>
      </DriveNotice>
      <PhotoFolderModal opened={changing} onClose={dialog.close} />
    </>
  );
}

function offerTexts(t: TFunction, offers: readonly OfferedDrive[]): Readonly<{ title: string; description: string }> {
  const [first, second] = offers;
  if (!first || second) return { title: t("photodrive.several"), description: t("photodrive.severaltext") };
  const { name, photos_not_there: count } = first;
  if (count > 0)
    return { title: t("photodrive.part", { name }), description: t("photodrive.parttext", { name, count }) };
  return first.another_drive
    ? { title: t("photodrive.copy", { name: first.name }), description: t("photodrive.copytext", { name: first.name }) }
    : { title: t("photodrive.found", { name: first.name }), description: t("photodrive.foundtext") };
}

function offerLabel(
  t: TFunction,
  offers: readonly OfferedDrive[],
  { name, another_drive: copy, photos_not_there: count }: OfferedDrive
): string {
  if (offers.length === 1) return t("photodrive.use");
  if (count > 0) return t("photodrive.usepart", { name, count });
  return copy ? t("photodrive.usecopy", { name }) : t("photodrive.usedrive", { name });
}

function OfferNotice({ offers }: Readonly<{ offers: readonly OfferedDrive[] }>) {
  const { t } = useTranslation();
  const accept = useAcceptPhotoDriveMutation();
  return (
    <DriveNotice {...offerTexts(t, offers)}>
      {offers.map(offer => (
        <Button
          key={offer.path}
          size="xs"
          variant="light"
          loading={accept.isPending && accept.variables === offer.path}
          disabled={accept.isPending}
          onClick={() => accept.mutate(offer.path)}
        >
          {offerLabel(t, offers, offer)}
        </Button>
      ))}
    </DriveNotice>
  );
}

export function PhotoDriveCard({ drive }: Readonly<{ drive: PhotoDrive }>) {
  return drive.offers.length > 0 ? <OfferNotice offers={drive.offers} /> : <SwitchedNotice name={drive.switched_to} />;
}
