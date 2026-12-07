import { File, Paths, UploadType } from "expo-file-system";
import { mediaHeaders } from "@librephotos/api-client";
import { serverAddress } from "@/lib/apiClient";
import { tokenStorage } from "@/lib/tokenStorage";

export async function uploadFaceAsAvatar(faceUrl: string, userId: number): Promise<void> {
  const headers = mediaHeaders(await tokenStorage.getAccessToken());
  const file = await File.downloadFileAsync(faceUrl, Paths.cache, { headers, idempotent: true });
  try {
    const result = await file.upload(`${serverAddress()}/api/user/${userId}/`, {
      httpMethod: "PATCH",
      uploadType: UploadType.MULTIPART,
      fieldName: "avatar",
      mimeType: "image/jpeg",
      headers,
      sessionType: "foreground",
    });
    if (result.status < 200 || result.status >= 300) throw new Error(`Avatar upload answered ${result.status}`);
  } finally {
    file.delete();
  }
}
