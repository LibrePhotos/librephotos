import type { ParseKeys } from "i18next";
import { t } from "../i18n";

const LABELS: Record<string, ParseKeys | undefined> = {
  "Exposure bias": "exifLabels.exposureBias",
  "Exposure program": "exifLabels.exposureProgram",
  Metering: "exif.metering",
  Flash: "exif.flash",
  "White balance": "exif.whitebalance",
  "Color space": "exifLabels.colorSpace",
  Altitude: "exifLabels.altitude",
  "35 mm equivalent": "searchfilter.range.focal35",
  Software: "exifLabels.software",
  Artist: "exifLabels.artist",
  Copyright: "rights.copyright",
  "Time zone": "usersettings.photos.timezone",
  "Bit depth": "exifLabels.bitDepth",
  Compression: "exifLabels.compression",
  Firmware: "exifLabels.firmware",
  Note: "exifLabels.note",
};

const FLASH: Record<string, ParseKeys | undefined> = {
  "No flash": "exifLabels.flash.none",
  "Fired (forced)": "exifLabels.flash.forced",
  "Fired (auto)": "exifLabels.flash.firedAuto",
  Fired: "exif.flashfired",
  Off: "exifLabels.flash.off",
  "Did not fire (auto)": "exifLabels.flash.notFiredAuto",
  "Did not fire": "exif.flashnotfired",
};

const RED_EYE = ", red-eye reduction";

export function exifLabel(label: string): string {
  const key = LABELS[label];
  return key ? t(key) : label;
}

export function exifValue(label: string, value: string): string {
  if (label !== "Flash") return value;
  const redEye = value.endsWith(RED_EYE);
  const base = redEye ? value.slice(0, -RED_EYE.length) : value;
  const key = FLASH[base];
  if (!key) return value;
  return redEye ? t("exifLabels.flash.redEye", { flash: t(key) }) : t(key);
}
