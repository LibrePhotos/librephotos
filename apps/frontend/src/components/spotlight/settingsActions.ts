import {
  IconCalendarEvent,
  IconCopy,
  IconFaceId,
  IconFolder,
  IconLanguage,
  IconLock,
  IconRobot,
  IconSettings,
  IconShare,
  IconUser,
  type Icon,
} from "@tabler/icons-react";
import type { useNavigate } from "@tanstack/react-router";
import type { ParseKeys, TFunction } from "i18next";
import React from "react";
import { SETTINGS_SECTIONS } from "../settings/sectionIds";
import { iconProps } from "./spotlightIcons";
import type { SpotlightAction } from "./useSpotlightActions";

type Entry = Readonly<{
  id: string;
  label: ParseKeys;
  description: ParseKeys;
  icon: Icon;
  section: keyof typeof SETTINGS_SECTIONS;
  keywords: string[];
}>;

const SETTINGS: readonly Entry[] = [
  {
    id: "nav-settings-scan",
    label: "usersettings.recognition.thingsandsearch",
    description: "spotlight.nav.thingsSettingsDesc",
    icon: IconSettings,
    section: "scan",
    keywords: ["scan", "confidence", "semantic search", "scene", "options", "settings"],
  },
  {
    id: "nav-settings-metadata",
    label: "usersettings.photos.files",
    description: "spotlight.nav.filesSettingsDesc",
    icon: IconSettings,
    section: "metadata",
    keywords: ["metadata", "sync", "sidecar", "timezone", "favorite", "rating", "rights", "settings"],
  },
  {
    id: "nav-settings-dates",
    label: "usersettings.photos.dates",
    description: "spotlight.nav.datesSettingsDesc",
    icon: IconCalendarEvent,
    section: "datetime",
    keywords: ["date", "time", "rules", "parsing", "settings"],
  },
  {
    id: "nav-settings-duplicates",
    label: "usersettings.photos.duplicates",
    description: "spotlight.nav.duplicatesSettingsDesc",
    icon: IconCopy,
    section: "duplicates",
    keywords: ["duplicate", "sensitivity", "settings"],
  },
  {
    id: "nav-settings-face",
    label: "spotlight.nav.peopleSettings",
    description: "spotlight.nav.peopleSettingsDesc",
    icon: IconFaceId,
    section: "faces",
    keywords: ["face", "recognition", "cluster", "clustering", "unknown faces", "people", "settings"],
  },
  {
    id: "nav-settings-llm",
    label: "usersettings.recognition.captions",
    description: "spotlight.nav.captionSettingsDesc",
    icon: IconRobot,
    section: "captions",
    keywords: ["caption", "context", "ai", "names", "places", "llm", "settings"],
  },
  {
    id: "nav-settings-sharing",
    label: "usersettings.sharing.links",
    description: "spotlight.nav.sharingSettingsDesc",
    icon: IconShare,
    section: "links",
    keywords: ["sharing", "public", "link", "location", "names", "settings"],
  },
  {
    id: "nav-settings-folder",
    label: "directorypicker.photofolder",
    description: "usersettings.account.folderhint",
    icon: IconFolder,
    section: "account",
    keywords: ["folder", "scan directory", "library", "settings"],
  },
  {
    id: "nav-profile-language",
    label: "spotlight.nav.changeLanguage",
    description: "spotlight.nav.changeLanguageDesc",
    icon: IconLanguage,
    section: "interface",
    keywords: ["language", "locale", "translation", "english", "german", "french", "spanish"],
  },
];

export function settingsActions(
  t: TFunction<"translation", undefined>,
  navigate: ReturnType<typeof useNavigate>,
  showsSharing: boolean
): SpotlightAction[] {
  return [
    ...SETTINGS.filter(({ section }) => showsSharing || section !== "links").map(
      ({ id, label, description, icon, section, keywords }) => ({
        id,
        label: t(label),
        description: t(description),
        leftSection: React.createElement(icon, iconProps),
        onClick: () => void navigate({ to: "/settings", hash: SETTINGS_SECTIONS[section] }),
        keywords,
      })
    ),
    {
      id: "nav-profile-password",
      label: t("spotlight.nav.changePassword"),
      description: t("spotlight.nav.changePasswordDesc"),
      leftSection: React.createElement(IconLock, iconProps),
      onClick: () => void navigate({ to: "/profile" }),
      keywords: ["password", "security", "change password"],
    },
    {
      id: "nav-profile-avatar",
      label: t("spotlight.nav.changeAvatar"),
      description: t("spotlight.nav.changeAvatarDesc"),
      leftSection: React.createElement(IconUser, iconProps),
      onClick: () => void navigate({ to: "/profile" }),
      keywords: ["avatar", "profile picture", "photo"],
    },
  ];
}
