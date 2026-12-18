import { SegmentedControl, TextInput } from "@mantine/core";
import { IconMusic, IconPhoto, IconSearch, IconVideo } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import classes from "./Library.module.css";

export type BrowserTab = "videos" | "photos" | "music";

export function LibraryTabs({
  tab,
  onTab,
  withMusic,
}: Readonly<{ tab: BrowserTab; onTab: (tab: BrowserTab) => void; withMusic: boolean }>) {
  const { t } = useTranslation();
  const data = [
    { value: "videos", label: <TabLabel icon={<IconVideo size={16} />} text={t("movieEditor.videos")} /> },
    { value: "photos", label: <TabLabel icon={<IconPhoto size={16} />} text={t("movieEditor.photos")} /> },
    ...(withMusic
      ? [{ value: "music", label: <TabLabel icon={<IconMusic size={16} />} text={t("movieEditor.music")} /> }]
      : []),
  ];
  return (
    <SegmentedControl
      fullWidth
      radius="xl"
      value={tab}
      aria-label={t("movieEditor.library")}
      onChange={value => onTab(value === "photos" ? "photos" : value === "music" ? "music" : "videos")}
      data={data}
    />
  );
}

function TabLabel({ icon, text }: Readonly<{ icon: React.ReactNode; text: string }>) {
  return (
    <span className={classes.tabLabel}>
      <span className={classes.tabIcon}>{icon}</span>
      {text}
    </span>
  );
}

export function LibrarySearch({ value, onChange }: Readonly<{ value: string; onChange: (value: string) => void }>) {
  const { t } = useTranslation();
  return (
    <TextInput
      size="sm"
      radius="md"
      leftSection={<IconSearch size={16} />}
      placeholder={t("movieEditor.searchLibrary")}
      aria-label={t("movieEditor.searchLibrary")}
      value={value}
      onChange={event => onChange(event.currentTarget.value)}
      onKeyDown={event => event.stopPropagation()}
    />
  );
}
