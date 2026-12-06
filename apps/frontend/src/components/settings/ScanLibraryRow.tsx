import {
  ActionIcon,
  Anchor,
  Button,
  Collapse,
  Grid,
  Group,
  List,
  Menu,
  Stack,
  Text,
  useComputedColorScheme,
  useMantineTheme,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconAdjustments as Adjustments,
  IconChevronDown as ChevronDown,
  IconQuestionMark as QuestionMark,
  IconRefresh as Refresh,
} from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { DateTime } from "luxon";
import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { parseInstant } from "../../util/dateUtils";
import { DisabledReason } from "../common/DisabledReason";
import type { LibraryWatch } from "../preparation/useLibraryWatch";
import { ACTION_MIN_WIDTH } from "./libraryLayout";
import { ADMIN_SECTIONS } from "./sectionIds";

type ScanLibraryRowProps = {
  /** Why job buttons are off: a job is running. Undefined while the queue takes jobs. */
  busyReason?: string;
  /** No scan directory and not an admin: scanning has to wait for an admin. */
  scanBlocked: boolean;
  watch: LibraryWatch | undefined;
  onScan: () => void;
  onRescan: () => void;
};

function WatchNote({ watch }: Readonly<{ watch: LibraryWatch }>) {
  const { t } = useTranslation();
  const lookedAt = watch.looked_at === null ? null : parseInstant(watch.looked_at);
  return (
    <Text fz="sm" c="dimmed">
      {t("settings.scanwatched")}
      {watch.limited && ` ${t("settings.scanwatchedlimited")}`}
      {watch.network && ` ${t("settings.scanwatchednetwork")}`}
      {lookedAt?.isValid &&
        ` ${t("settings.scanwatchedlookedat", { date: lookedAt.toLocaleString(DateTime.DATETIME_MED) })}`}
    </Text>
  );
}

/** The Scan library row: its help, and the scan button with rescan in its menu. */
export function ScanLibraryRow({ busyReason, scanBlocked, watch, onScan, onRescan }: ScanLibraryRowProps) {
  const [isScanHelpOpen, { toggle: toggleScanHelp }] = useDisclosure(false);
  const { t } = useTranslation();
  const theme = useMantineTheme();
  const colorScheme = useComputedColorScheme();
  // Scan directories are set in the Admin Area's users table: superusers get a link to it (#2037).
  const adminLink = useCurrentUserSelfDetailsQuery().data?.is_superuser === true;
  const scanReason = busyReason ?? (scanBlocked ? t("toasts.scan_directory_required") : undefined);
  const variant = watch ? "outline" : "filled";
  const filledSeparator = colorScheme === "dark" ? `1px solid ${theme.colors.dark[7]}` : `1px solid ${theme.white}`;

  return (
    <Grid>
      <Grid.Col span={{ base: 12, sm: "auto" }}>
        <Stack gap={0}>
          <Group gap="xs">
            <Text>{t("settings.scanlibrary")}</Text>
            {/* The handler sits on the button, not the icon, so Enter and Space work too. */}
            <ActionIcon
              radius="xl"
              variant="light"
              size="xs"
              aria-label={t("settings.scanhelp")}
              aria-expanded={isScanHelpOpen}
              aria-controls="scan-library-help"
              onClick={toggleScanHelp}
            >
              <QuestionMark size={14} />
            </ActionIcon>
          </Group>
          {watch ? (
            <WatchNote watch={watch} />
          ) : (
            <Text fz="sm" c="dimmed">
              {t("settings.scanphotosdescription")}
            </Text>
          )}
          {adminLink && (
            <Anchor fz="sm" renderRoot={props => <Link to="/admin" hash={ADMIN_SECTIONS.users} {...props} />}>
              <Group gap={4} component="span" wrap="nowrap">
                <Adjustments size={14} />
                {t("settings.changephotofolders")}
              </Group>
            </Anchor>
          )}
          {scanBlocked && (
            <Text fz="sm" c="orange">
              {t("toasts.scan_directory_required")}
            </Text>
          )}
          {/* In the description column, so the collapsed help adds no gap to the rows. */}
          <Collapse expanded={isScanHelpOpen} id="scan-library-help">
            <Stack gap={0} mt="xs">
              <Text>{t("settings.scanhelpheading")}</Text>
              <List>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item1" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item2" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item3" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item4" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item5" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item6" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item7" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item8" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item9" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item10" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item11" />
                  </Text>
                </List.Item>
                <List.Item>
                  <Text fz="sm" c="dimmed">
                    <Trans i18nKey="settings.scannextclouddescription.item12" />
                  </Text>
                </List.Item>
              </List>
            </Stack>
          </Collapse>
        </Stack>
      </Grid.Col>
      <Grid.Col span={{ base: 12, sm: "content" }} miw={ACTION_MIN_WIDTH}>
        <Group wrap="nowrap" gap={0} justify="flex-end">
          <DisabledReason reason={scanReason}>
            <Button
              onClick={onScan}
              leftSection={<Refresh />}
              variant={variant}
              style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
              fullWidth
            >
              {watch ? t("settings.scannow") : t("settings.statusscanphotosfalse")}
            </Button>
          </DisabledReason>
          <Menu transitionProps={{ transition: "pop" }} position="bottom-end" withinPortal>
            {/* Outside Menu.Target, so its click handler replaces the one that opens the menu. */}
            <DisabledReason reason={scanReason}>
              <Menu.Target>
                <ActionIcon
                  variant={variant}
                  size={36}
                  aria-label={t("settings.statusrescanphotosfalse")}
                  style={{
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                    ...(watch ? { borderLeft: 0 } : { border: 0, borderLeft: filledSeparator }),
                  }}
                >
                  <ChevronDown size="1rem" />
                </ActionIcon>
              </Menu.Target>
            </DisabledReason>
            <Menu.Dropdown>
              <DisabledReason reason={scanReason} position="left">
                <Menu.Item leftSection={<Refresh size="1rem" />} onClick={onRescan}>
                  {t("settings.statusrescanphotosfalse")}
                </Menu.Item>
              </DisabledReason>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Grid.Col>
    </Grid>
  );
}
