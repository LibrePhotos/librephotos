import type { Permission } from "react-native";
import type { MediaAccess } from "./types";

export type PermissionCheck = (permission: Permission) => Promise<boolean>;

export const MEDIA_LOCATION: Permission = "android.permission.ACCESS_MEDIA_LOCATION";

const LOCATION_PERMISSION_SDK = 29;
const MEDIA_PERMISSIONS_SDK = 33;
const USER_SELECTED_SDK = 34;

export async function readsLocation(check: PermissionCheck, sdk: number): Promise<boolean> {
  return sdk < LOCATION_PERMISSION_SDK || (await check(MEDIA_LOCATION));
}

export async function photoAccessOnly(check: PermissionCheck, sdk: number): Promise<MediaAccess> {
  if (sdk < MEDIA_PERMISSIONS_SDK) return (await check("android.permission.READ_EXTERNAL_STORAGE")) ? "all" : "none";
  const images = await check("android.permission.READ_MEDIA_IMAGES");
  if (images && (await check("android.permission.READ_MEDIA_VIDEO"))) return "all";
  if (sdk >= USER_SELECTED_SDK && (await check("android.permission.READ_MEDIA_VISUAL_USER_SELECTED"))) return "limited";
  return "none";
}
