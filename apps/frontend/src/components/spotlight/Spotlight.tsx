import { Button, Group, Modal, Stack } from "@mantine/core";
import { Spotlight as MantineSpotlight } from "@mantine/spotlight";
import { IconSearch } from "@tabler/icons-react";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteMissingPhotosMutation } from "../../api_client/photos/hooks";
import { useFetchCountStatsQuery } from "../../api_client/stats/hooks";
import { notification } from "../../service/notifications";
import { MissingPhotosConfirmText } from "../settings/MissingPhotosBadge";
import classes from "./Spotlight.module.css";
import { AVATAR_SIZE, SEARCH_FAILED_ID, useSpotlightActions } from "./useSpotlightActions";

export function ConfirmDeleteMissingPhotosModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const deleteMissingPhotos = useDeleteMissingPhotosMutation();
  const { data: countStats } = useFetchCountStatsQuery();

  return (
    <Modal opened={opened} onClose={onClose} title={t("settings.missingphotosbutton")} centered>
      <Stack>
        <MissingPhotosConfirmText count={countStats?.num_missing_photos} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            color="red"
            onClick={() => {
              deleteMissingPhotos.mutate(undefined, { onSuccess: () => notification.deleteMissingPhotos() });
              onClose();
            }}
          >
            {t("confirm")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function SpotlightProvider() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { actions, filterOptions, deleteMissingConfirm } = useSpotlightActions(query);

  const handleQueryChange = useCallback(
    (newQuery: string) => {
      setQuery(newQuery);
      filterOptions(newQuery);
    },
    [filterOptions]
  );

  const chosen = useRef(false);
  const clearingActions = useMemo(
    () =>
      actions.map(group => ({
        ...group,
        actions: group.actions.map(action => ({
          ...action,
          onClick: () => {
            chosen.current = action.id !== SEARCH_FAILED_ID;
            action.onClick();
          },
        })),
      })),
    [actions]
  );

  return (
    <>
      <MantineSpotlight
        actions={clearingActions}
        clearQueryOnClose={false}
        onSpotlightOpen={() => (chosen.current = false)}
        transitionProps={{
          duration: 200,
          transition: "pop",
          onExited: () => {
            if (chosen.current) handleQueryChange("");
          },
        }}
        query={query}
        onQueryChange={handleQueryChange}
        nothingFound={t("spotlight.nothingFound")}
        highlightQuery
        // The limit counts across groups: on open, search suggestions alone would fill
        // it and hide every command, so the empty palette lists everything and scrolls.
        // Only then: a scrollable palette is always its full max height.
        limit={query.trim() ? 7 : Infinity}
        scrollable={!query.trim()}
        // Mantine 9 no longer puts the Spotlight root/content/body classes on the modal it
        // renders, so the rules that cap a scrollable palette at maxHeight never matched
        // and it grew to the full window height. Hand the classes back.
        classNames={{
          root: MantineSpotlight.classes.root,
          content: `${MantineSpotlight.classes.content} ${classes.palette}`,
          body: MantineSpotlight.classes.body,
          action: classes.action,
        }}
        // One width for icons and avatars, so every label starts at the same x
        styles={{
          actionSection: {
            width: AVATAR_SIZE,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          },
        }}
        shortcut={["mod + k", "mod + p", "/"]}
        searchProps={{
          leftSection: <IconSearch size={20} stroke={1.5} />,
          placeholder: t("spotlight.placeholder"),
          onFocus: event => event.currentTarget.select(),
        }}
      />
      <ConfirmDeleteMissingPhotosModal opened={deleteMissingConfirm.opened} onClose={deleteMissingConfirm.close} />
    </>
  );
}
