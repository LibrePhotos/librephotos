import type { NameShare } from "@librephotos/api-client";
import { Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { useDeleteNameShareMutation } from "../../api_client/nameShares/hooks";
import { UserAvatar } from "../common/UserAvatar";
import { firstName, personName } from "../libraryShare/libraryShareFields";
import { ConfirmModal } from "../modals/ConfirmModal";
import { SharingRow } from "../sharing/SharingRow";
import { useNameShares } from "./useNameShares";

function NamesFrom({ share }: Readonly<{ share: NameShare }>) {
  const { t } = useTranslation();
  const [asking, ask] = useDisclosure(false);
  const remove = useDeleteNameShareMutation();
  const name = firstName(share.owner);
  return (
    <>
      <SharingRow
        icon={<UserAvatar user={share.owner} size={24} />}
        title={t("nameSharing.namesFrom", { name: personName(share.owner) })}
        description={t("nameSharing.fromIntro")}
        action={
          <Button size="sm" variant="default" aria-label={t("nameSharing.stopTitle", { name })} onClick={ask.open}>
            {t("nameSharing.stop")}
          </Button>
        }
      />
      <ConfirmModal
        opened={asking}
        onClose={ask.close}
        onConfirm={() => remove.mutate({ shareId: share.id, side: "recipient", name }, { onSuccess: ask.close })}
        loading={remove.isPending}
        title={t("nameSharing.stopTitle", { name })}
        message={t("nameSharing.stopMessage", { name })}
        confirmLabel={t("nameSharing.stop")}
      />
    </>
  );
}

export function NamesFromOthersSection() {
  const { received } = useNameShares();
  return received.map(share => <NamesFrom key={share.id} share={share} />);
}
