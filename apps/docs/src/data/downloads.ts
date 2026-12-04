const LATEST_RELEASE = "https://github.com/LibrePhotos/librephotos/releases/latest/download";

export const RELEASE_ASSETS = {
  serverWindows: "LibrePhotos-Setup.exe",
  serverMac: "LibrePhotos-Server-macos-arm64.dmg",
  viewerWindows: "librephotos-desktop-windows-x64-setup.exe",
  viewerMac: "librephotos-desktop-macos-universal.dmg",
} as const;

export type ReleaseAsset = keyof typeof RELEASE_ASSETS;

export function downloadUrl(asset: ReleaseAsset): string {
  return `${LATEST_RELEASE}/${RELEASE_ASSETS[asset]}`;
}

export const VIEWER_STORE_URL = "https://apps.microsoft.com/detail/9PPB50KW4X52";
