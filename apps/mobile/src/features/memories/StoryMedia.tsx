import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";

export function StoryStill({
  uri,
  headers,
  fill = false,
  testID,
}: {
  uri: string;
  headers: Record<string, string>;
  fill?: boolean;
  testID?: string;
}) {
  const { width, height } = useWindowDimensions();
  return (
    <Image
      testID={testID}
      source={{ uri, headers }}
      style={{ width, height }}
      contentFit={fill ? "cover" : "contain"}
      cachePolicy="disk"
      transition={200}
    />
  );
}

export function StoryVideo({
  uri,
  headers,
  paused,
  onPosition,
  onEnded,
  onFailed,
  testID,
}: {
  uri: string;
  headers: Record<string, string>;
  paused: boolean;
  onPosition: (ms: number, durationMs: number) => void;
  onEnded: () => void;
  onFailed: () => void;
  testID?: string;
}) {
  const { width, height } = useWindowDimensions();
  const player = useVideoPlayer({ uri, headers }, (instance) => {
    instance.muted = true;
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.1;
  });

  useEffect(() => {
    const report = (seconds: number) => onPosition(seconds * 1000, (player.duration || 0) * 1000);
    report(player.currentTime || 0);
    const subscriptions = [
      player.addListener("sourceLoad", ({ duration }) => onPosition((player.currentTime || 0) * 1000, duration * 1000)),
      player.addListener("timeUpdate", ({ currentTime }) => report(currentTime)),
      player.addListener("playToEnd", onEnded),
      player.addListener("statusChange", ({ status }) => {
        if (status === "error") onFailed();
      }),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player, onPosition, onEnded, onFailed]);

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  return (
    <VideoView
      testID={testID}
      player={player}
      style={{ width, height }}
      contentFit="contain"
      nativeControls={false}
      allowsPictureInPicture={false}
    />
  );
}
