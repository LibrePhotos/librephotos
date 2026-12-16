import { Linking, PermissionsAndroid } from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { MEDIA_LOCATION } from "@/sync/device/android-media-access";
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

export async function askForLocationAccess(): Promise<boolean> {
  if ((await PermissionsAndroid.request(MEDIA_LOCATION)) === PermissionsAndroid.RESULTS.GRANTED) return true;
  await Linking.openSettings();
  return false;
}
