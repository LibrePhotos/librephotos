import type { NameShare } from "@librephotos/api-client";
import { Button, Group, Stack, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconFaceId } from "@tabler/icons-react";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchUserListQuery } from "../../api_client/user/hooks";
import { ErrorState } from "../common/ErrorState";
import { useListFailure } from "../common/useListFailure";
import { UserAvatar } from "../common/UserAvatar";
import { firstName, personName } from "../libraryShare/libraryShareFields";
import { ShareChip } from "../sharing/ShareChip";
import { SharingRow } from "../sharing/SharingRow";
import { ChangeNamesModal, ShareNamesModal } from "./ShareNamesModal";
import { useNameShares } from "./useNameShares";

const FOCUS_LOST_AFTER_MS = 50;

function NameChips({ share }: Readonly<{ share: NameShare }>) {
  const { t } = useTranslation();
  const groups = share.groups ?? [];
  if (!share.everyone && groups.length === 0) {
    return <ShareChip shared={false}>{t("nameSharing.noOne")}</ShareChip>;
  }
  const chips = share.everyone
    ? [{ key: "everyone", label: t("facesdashboard.everyone") }]
    : groups.map(group => ({ key: String(group.id), label: group.name }));
  return (
    <Group gap={4}>
      {chips.map(chip => (
        <ShareChip key={chip.key} shared>
          {chip.label}
        </ShareChip>
      ))}
    </Group>
  );
}

function RecipientRow({ share, onChange }: Readonly<{ share: NameShare; onChange: () => void }>) {
  const { t } = useTranslation();
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Group gap="sm" wrap="nowrap" miw={0}>
        <UserAvatar user={share.recipient} />
        <Stack gap={2} miw={0}>
          <Text fw={500} size="sm" truncate>
            {personName(share.recipient)}
          </Text>
          <NameChips share={share} />
        </Stack>
      </Group>
      <Button
        size="xs"
        variant="default"
        flex="none"
        aria-label={t("nameSharing.changeFor", { name: firstName(share.recipient) })}
        onClick={onChange}
      >
        {t("nameSharing.change")}
      </Button>
    </Group>
  );
}

function useFocusWhenOneEnds(shares: number) {
  const button = useRef<HTMLButtonElement>(null);
  const before = useRef(shares);
  useEffect(() => {
    const ended = shares < before.current;
    before.current = shares;
    if (!ended) return undefined;
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) button.current?.focus();
    }, FOCUS_LOST_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shares]);
  return button;
}

export function YourNamesSection() {
  const { t } = useTranslation();
  const { query, given, received, selfId } = useNameShares();
  const shareButton = useFocusWhenOneEnds(given.length + received.length);
  const { data: users = [] } = useFetchUserListQuery();
  const failure = useListFailure(query);
  const [shareOpened, shareDialog] = useDisclosure(false);
  const [changed, setChanged] = useState<number | null>(null);
  const [changeOpened, changeDialog] = useDisclosure(false);
  const changedShare = given.find(share => share.id === changed);
  const sharedWith = new Set(given.map(share => share.recipient.id));
  const others = users.filter(user => user.id !== selfId);
  const candidates = others.filter(user => !sharedWith.has(user.id));
  if (selfId === undefined || (others.length === 0 && given.length === 0)) return null;

  return (
    <>
      <SharingRow
        icon={<IconFaceId size={24} stroke={1.5} />}
        title={t("nameSharing.names")}
        description={t("nameSharing.intro")}
        action={
          candidates.length > 0 && !query.isLoading && !failure ? (
            <Button ref={shareButton} size="sm" variant="light" onClick={shareDialog.open}>
              {t("nameSharing.share")}
            </Button>
          ) : null
        }
      >
        {failure || given.length > 0 ? (
          <Stack gap="sm">
            {failure && <ErrorState failure={failure} compact />}
            {given.map(share => (
              <RecipientRow
                key={share.id}
                share={share}
                onChange={() => {
                  setChanged(share.id);
                  changeDialog.open();
                }}
              />
            ))}
          </Stack>
        ) : null}
      </SharingRow>
      <ShareNamesModal opened={shareOpened} onClose={shareDialog.close} users={candidates} />
      {changedShare && <ChangeNamesModal opened={changeOpened} onClose={changeDialog.close} share={changedShare} />}
    </>
  );
}
