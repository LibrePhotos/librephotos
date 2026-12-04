import { Alert, Stack, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { shareReach, type ShareReach } from "./shareReach";

type Subject = "photo" | "photos" | "links";

const NOTES: Record<Exclude<ShareReach, "anywhere">, Record<Subject, ParseKeys>> = {
  computer: {
    photo: "sharing.reach.computerphoto",
    photos: "sharing.reach.computerphotos",
    links: "sharing.reach.computerlinks",
  },
  home: { photo: "sharing.reach.homephoto", photos: "sharing.reach.homephotos", links: "sharing.reach.homelinks" },
};

type Props = Readonly<{
  link: string;
  subject: Subject;
  children?: React.ReactNode;
}>;

export function ShareReachNote({ link, subject, children }: Props) {
  const { t } = useTranslation();
  const reach = shareReach(link);
  if (reach === "anywhere") return null;
  return (
    <Alert variant="light" color="orange" icon={<IconAlertTriangle size={ICON_SIZE.inline} />}>
      <Stack gap="xs" align="flex-start">
        <Text size="sm">{t(NOTES[reach][subject])}</Text>
        {children}
      </Stack>
    </Alert>
  );
}
