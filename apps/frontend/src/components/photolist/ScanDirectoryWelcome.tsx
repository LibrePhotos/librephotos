import { Box, Button, Center, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconFolderSearch, IconPhoto as Photo } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { PhotoFolderModal } from "../setup/PhotoFolderModal";

// The timeline of an admin without a scan directory: a welcome and the button that sets one up.
export function ScanDirectoryWelcome() {
  const { t } = useTranslation();
  const [modalOpen, { open: openModal, close: closeModal }] = useDisclosure(false);

  return (
    <Center h="calc(100vh - 120px)">
      <Stack align="center" gap="lg">
        <ThemeIcon size={80} radius="xl" variant="light" color="green">
          <IconFolderSearch size={45} />
        </ThemeIcon>
        <Box ta="center">
          <Title order={2} mb="xs">
            {t("defaultheader.welcome")}
          </Title>
          <Text c="dimmed" size="lg" maw={400}>
            {t("defaultheader.setup")}
          </Text>
        </Box>
        {/* The page's one main action: tonal */}
        <Button size="md" variant="light" leftSection={<Photo size={18} />} onClick={openModal}>
          {t("defaultheader.gettingstarted")}
        </Button>
        <PhotoFolderModal opened={modalOpen} onClose={closeModal} />
      </Stack>
    </Center>
  );
}
