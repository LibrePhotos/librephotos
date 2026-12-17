import { Anchor, Button, FocusTrap, Group, Modal, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { IconExternalLink as ExternalLink } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchImageTagQuery } from "../../api_client/server";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { localizeRelease, whatsNewLanguage, type LocalizedRelease, type WhatsNewLanguage } from "./localizeRelease";
import { releasesForMenu, withHighlights } from "./selectUnseen";
import classes from "./WhatsNewModal.module.css";
import { WHATS_NEW_RELEASES, type WhatsNewHighlight } from "./whatsNewReleases";

type WhatsNewModalProps = Readonly<{
  opened: boolean;
  onClose: () => void;
  /** The releases to show, by tag (the card's unseen ones); null for the running one and earlier. */
  releases: readonly string[] | null;
}>;

/** The releases the dialog shows, newest first, with only the highlights this user may see. */
function useShownReleases(tags: readonly string[] | null): LocalizedRelease[] {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: imageInfos } = useFetchImageTagQuery();
  const language = whatsNewLanguage(useFormatLocale());
  const isAdmin = user?.is_superuser === true;
  const shown =
    tags === null
      ? releasesForMenu(WHATS_NEW_RELEASES, imageInfos?.image_tag ?? "", isAdmin)
      : withHighlights(
          WHATS_NEW_RELEASES.filter(release => tags.includes(release.release)),
          isAdmin
        );
  return shown.map(release => localizeRelease(release, language));
}

/** The release's after-update steps, above its highlights. */
function AfterUpdateSection({ release, onOpen }: Readonly<{ release: LocalizedRelease; onOpen: () => void }>) {
  const { t } = useTranslation();
  if (release.after_update.length === 0) return null;
  return (
    <Stack gap={0}>
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={4}>
        {t("whatsnew.afterupdate")}
      </Text>
      {release.after_update.map(step => (
        <HighlightItem key={step.id} highlight={step} lang={release.lang} onOpen={onOpen} />
      ))}
      {release.highlights.length > 0 ? (
        <Text size="xs" fw={700} tt="uppercase" c="dimmed" mt="lg">
          {t("whatsnew.highlights")}
        </Text>
      ) : null}
    </Stack>
  );
}

function HighlightItem({
  highlight,
  lang,
  onOpen,
}: Readonly<{ highlight: WhatsNewHighlight; lang: WhatsNewLanguage; onOpen: () => void }>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const path = highlight.open_in_app;
  return (
    // A flat row of the dialog's one surface, a hairline between rows: no card inside the card
    <div className={classes.item}>
      <Stack gap={4}>
        <Title order={3} size="h5" fw={600} lang={lang}>
          {highlight.title}
        </Title>
        <Text size="sm" lang={lang}>
          {highlight.body}
        </Text>
        <Group gap="md">
          {path ? (
            <Anchor
              component="button"
              type="button"
              size="sm"
              onClick={() => {
                onOpen();
                void navigate({ href: path });
              }}
            >
              {t("whatsnew.openinapp")}
            </Anchor>
          ) : null}
          <Anchor href={highlight.learn_more} target="_blank" rel="noreferrer" size="sm">
            {t("whatsnew.learnmore")}
          </Anchor>
        </Group>
      </Stack>
    </div>
  );
}

export function WhatsNewModal({ opened, onClose, releases: tags }: WhatsNewModalProps) {
  const { t } = useTranslation();
  const releases = useShownReleases(tags);
  const [selected, setSelected] = useState(releases[0]?.release ?? "");
  const release = releases.find(candidate => candidate.release === selected) ?? releases[0];

  return (
    <Modal size={DIALOG_SIZE.lg} opened={opened} onClose={onClose} title={t("whatsnew.dialogtitle")}>
      {/* No focus ring at open: nothing is focused until Tab */}
      <FocusTrap.InitialFocus />
      <Stack>
        {releases.length > 1 ? (
          <SegmentedControl
            aria-label={t("whatsnew.release")}
            value={release?.release ?? ""}
            onChange={setSelected}
            data={releases.map(candidate => candidate.release)}
          />
        ) : null}
        {release ? (
          <>
            <Text c="dimmed" size="sm" lang={release.lang}>
              {release.summary}
            </Text>
            <AfterUpdateSection release={release} onOpen={onClose} />
            <div>
              {release.highlights.map(highlight => (
                <HighlightItem key={highlight.id} highlight={highlight} lang={release.lang} onOpen={onClose} />
              ))}
            </div>
          </>
        ) : (
          <Text c="dimmed">{t("whatsnew.nothing")}</Text>
        )}
        <Group justify="space-between">
          {release ? (
            // The dialog's one primary is Close; the release notes are a quiet link out
            <Button
              variant="subtle"
              component="a"
              href={release.url}
              target="_blank"
              rel="noreferrer"
              leftSection={<ExternalLink size={16} />}
            >
              {t("whatsnew.releasenotes")}
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={onClose}>{t("whatsnew.done")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
