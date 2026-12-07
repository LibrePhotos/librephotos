import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";

export function StoryStill({ uri, headers, testID }: { uri: string; headers: Record<string, string>; testID?: string }) {
  const { width, height } = useWindowDimensions();
  return (
    <Image
      testID={testID}
      source={{ uri, headers }}
      style={{ width, height }}
      contentFit="contain"
      cachePolicy="disk"
      transition={200}
    />
  );
}

export function StoryVideo({
  uri,
  headers,
  paused,
  onLoaded,
  onEnded,
  onFailed,
  testID,
}: {
  uri: string;
  headers: Record<string, string>;
  paused: boolean;
  onLoaded: (ms: number) => void;
  onEnded: () => void;
  onFailed: () => void;
  testID?: string;
}) {
  const { width, height } = useWindowDimensions();
  const player = useVideoPlayer({ uri, headers }, (instance) => {
    instance.muted = true;
    instance.loop = false;
    instance.play();
  });

  useEffect(() => {
    const subscriptions = [
      player.addListener("sourceLoad", ({ duration }) => onLoaded(duration * 1000)),
      player.addListener("playToEnd", onEnded),
      player.addListener("statusChange", ({ status }) => {
        if (status === "error") onFailed();
      }),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player, onLoaded, onEnded, onFailed]);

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
