import { Linking } from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { READ_PERMISSIONS } from "@/sync/device/expo-media-provider";

export async function askForPhotoAccess(): Promise<boolean> {
  const current = await MediaLibrary.getPermissionsAsync(false, READ_PERMISSIONS);
  if (current.granted) return true;
  if (current.canAskAgain) {
    const asked = await MediaLibrary.requestPermissionsAsync(false, READ_PERMISSIONS);
    if (asked.granted || asked.canAskAgain) return asked.granted;
  }
  await Linking.openSettings();
  return false;
}
