import { Text } from "@mantine/core";
import { IconUsers } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { LibraryEmptyState } from "../preparation/LibraryEmptyState";
import { FacesReviewLink, useFacesToReview } from "./FacesReviewLink";

export function NoPeopleYet() {
  const { t } = useTranslation();
  const facesWait = useFacesToReview() > 0;
  return (
    <LibraryEmptyState
      icon={<IconUsers size={40} />}
      title={t(facesWait ? "emptystate.facesTab.labeled.title" : "emptystate.people.title")}
      description={t("emptystate.people.description")}
      actionLabel={t(facesWait ? "personalbum.namepeople" : "emptystate.goToFaces")}
      actionLink="/faces"
    />
  );
}

export function NoPeopleInRow() {
  const { t } = useTranslation();
  return useFacesToReview() > 0 ? <FacesReviewLink /> : <Text c="dimmed">{t("emptystate.people.title")}</Text>;
}
