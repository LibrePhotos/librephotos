import type { NameShare } from "@librephotos/api-client";
import { Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useDeleteNameShareMutation } from "../../api_client/nameShares/hooks";
import { UserAvatar } from "../common/UserAvatar";
import { FACES_SEARCH_DEFAULTS } from "../facedashboard/facesTab";
import { firstName, personName } from "../libraryShare/libraryShareFields";
import { ConfirmModal } from "../modals/ConfirmModal";
import { SharingRow } from "../sharing/SharingRow";
import { useNameShares } from "./useNameShares";
import { useFacesNamedBy } from "./useNewNames";

const SUGGESTIONS = { ...FACES_SEARCH_DEFAULTS, tab: "inferred" } as const;

function NamesFrom({ share, waiting }: Readonly<{ share: NameShare; waiting: number }>) {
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
          <>
            {waiting > 0 && (
              <Button
                size="sm"
                aria-label={t("nameSharing.reviewFrom", { count: waiting, name })}
                renderRoot={props => <Link {...props} to="/faces" search={SUGGESTIONS} />}
              >
                {t("nameSharing.review", { count: waiting })}
              </Button>
            )}
            <Button size="sm" variant="default" aria-label={t("nameSharing.stopTitle", { name })} onClick={ask.open}>
              {t("nameSharing.stop")}
            </Button>
          </>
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
  const facesNamedBy = useFacesNamedBy(received.length > 0);
  return received.map(share => <NamesFrom key={share.id} share={share} waiting={facesNamedBy(share.owner.id)} />);
}
