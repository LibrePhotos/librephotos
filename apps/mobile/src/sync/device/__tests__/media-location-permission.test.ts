import { join } from "node:path";
import { getConfig, type ExpoConfig } from "expo/config";
import { withStaticPlugin } from "expo/config-plugins";

const projectRoot = join(__dirname, "../../../..");

function mediaLibraryPlugin(config: ExpoConfig): string | [string, unknown] {
  for (const entry of config.plugins ?? []) {
    if (Array.isArray(entry) && entry[0] === "expo-media-library" && entry.length === 2) return entry;
  }
  return "expo-media-library";
}

describe("the Android build of the app", () => {
  it("may read where a photo was taken, so backups keep their GPS location", () => {
    const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });
    const built = withStaticPlugin(
      { ...exp, android: { ...exp.android }, _internal: { projectRoot } },
      { plugin: mediaLibraryPlugin(exp) }
    );
    expect(built.android?.permissions).toContain("android.permission.ACCESS_MEDIA_LOCATION");
  });
});
