import type { Permission } from "react-native";
import { MEDIA_LOCATION, photoAccessOnly, readsLocation } from "../android-media-access";

function granting(...granted: Permission[]) {
  return async (permission: Permission) => granted.includes(permission);
}

describe("reading where an Android photo was taken", () => {
  it("needs the media location permission from Android 10 on", async () => {
    expect(await readsLocation(granting(), 29)).toBe(false);
    expect(await readsLocation(granting(MEDIA_LOCATION), 36)).toBe(true);
  });

  it("is always possible before Android 10", async () => {
    expect(await readsLocation(granting(), 28)).toBe(true);
  });
});

describe("photo access apart from the location", () => {
  it("is all photos when photos and videos are allowed", async () => {
    const check = granting("android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO");
    expect(await photoAccessOnly(check, 36)).toBe("all");
  });

  it("is the picked photos under limited access", async () => {
    expect(await photoAccessOnly(granting("android.permission.READ_MEDIA_VISUAL_USER_SELECTED"), 34)).toBe("limited");
  });

  it("has no limited access before Android 14", async () => {
    expect(await photoAccessOnly(granting("android.permission.READ_MEDIA_VISUAL_USER_SELECTED"), 33)).toBe("none");
  });

  it("reads the storage permission before Android 13", async () => {
    expect(await photoAccessOnly(granting("android.permission.READ_EXTERNAL_STORAGE"), 30)).toBe("all");
    expect(await photoAccessOnly(granting(), 30)).toBe("none");
  });

  it("is none when only pictures but not videos are allowed", async () => {
    expect(await photoAccessOnly(granting("android.permission.READ_MEDIA_IMAGES"), 33)).toBe("none");
  });
});
