import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";

export function MotionPhotoClip({
  uri,
  headers,
  width,
  height,
  onEnd,
  onError,
}: {
  uri: string;
  headers: Record<string, string>;
  width: number;
  height: number;
  onEnd: () => void;
  onError: () => void;
}) {
  const player = useVideoPlayer({ uri, headers }, (instance) => {
    instance.loop = false;
    instance.play();
  });
  useEventListener(player, "playToEnd", onEnd);
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") onError();
  });
  return (
    <VideoView
      testID="viewer-motion-clip"
      player={player}
      style={{ width, height }}
      contentFit="contain"
      nativeControls={false}
      allowsPictureInPicture={false}
    />
  );
}
