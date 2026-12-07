import { Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { squareThumbnailUrl, type Photo, type PhotoStackDetail } from "@librephotos/api-client";
import { useTheme } from "@/theme";
import type { StackPhotoTarget } from "@/features/organize/useStackActions";
import { LinkButton, Note, OnlineOnlyButton, Section } from "./InfoPrimitives";

export type StackSectionProps = {
  detail: Pick<Photo, "image_hash" | "stacks"> | null;
  isCached: boolean;
  isOnline: boolean;
  canEdit: boolean;
  busy: boolean;
  serverAddress: string;
  headers: Record<string, string>;
  onOpenPhoto: (imageHash: string) => void;
  onOpenStack: (stackId: string) => void;
  onSetCover: (target: StackPhotoTarget) => void;
  onRemove: (target: StackPhotoTarget) => void;
  testID?: string;
};

export function StackSection(props: StackSectionProps) {
  const { t } = useTranslation();
  const stacks = props.detail?.stacks ?? [];
  return (
    <Section testID={props.testID ?? "viewer-stack-section"} title={t("viewer.stacks")} icon="stack">
      {!props.isCached ? (
        <Note testID="viewer-stack-unsynced" tone="offline" text={t("viewer.notSyncedYet")} />
      ) : stacks.length === 0 ? (
        <Note testID="viewer-stack-empty" text={t("viewer.noStack")} />
      ) : (
        stacks.map((stack) => <OneStack key={stack.id} stack={stack} {...props} />)
      )}
    </Section>
  );
}

function OneStack({ stack, ...props }: StackSectionProps & { stack: PhotoStackDetail }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const current = props.detail?.image_hash ?? "";
  const target: StackPhotoTarget = {
    stackId: stack.id,
    imageHash: current,
    stackHashes: stack.photos.map((photo) => photo.image_hash),
  };
  const isCover = stack.photos.some((photo) => photo.image_hash === current && photo.is_primary);
  return (
    <View testID={`viewer-stack-${stack.id}`} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ color: theme.text, fontSize: 13, flex: 1 }}>
          {`${t(`stacks.type.${stack.type}`)} · ${t("stacks.photoCount", { count: stack.photo_count })}`}
        </Text>
        {props.canEdit ? (
          <LinkButton testID={`viewer-stack-open-${stack.id}`} label={t("viewer.openStack")} onPress={() => props.onOpenStack(stack.id)} disabled={!props.isOnline} />
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {stack.photos.map((photo) => {
          const isCurrent = photo.image_hash === current;
          return (
            <Pressable
              key={photo.id}
              testID={`viewer-stack-photo-${photo.image_hash}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isCurrent }}
              onPress={isCurrent ? undefined : () => props.onOpenPhoto(photo.image_hash)}
            >
              <Image
                source={{ uri: squareThumbnailUrl(props.serverAddress, photo.image_hash), headers: props.headers }}
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 8,
                  borderWidth: photo.is_primary ? 2 : 0,
                  borderColor: theme.brand,
                  opacity: isCurrent ? 1 : 0.75,
                  backgroundColor: theme.border,
                }}
                contentFit="cover"
                cachePolicy="disk"
              />
            </Pressable>
          );
        })}
      </ScrollView>
      {props.canEdit ? (
        <View style={{ flexDirection: "row", gap: 16 }}>
          {isCover ? (
            <Note testID={`viewer-stack-is-cover-${stack.id}`} text={t("stacks.isCover")} />
          ) : (
            <StackAction
              testID={`viewer-stack-cover-${stack.id}`}
              label={t("stacks.makeCover")}
              isOnline={props.isOnline}
              busy={props.busy}
              onPress={() => props.onSetCover(target)}
            />
          )}
          <StackAction
            testID={`viewer-stack-remove-${stack.id}`}
            label={t("stacks.removeFromStack")}
            isOnline={props.isOnline}
            busy={props.busy}
            onPress={() => props.onRemove(target)}
          />
        </View>
      ) : null}
    </View>
  );
}

function StackAction({
  label,
  isOnline,
  busy,
  onPress,
  testID,
}: {
  label: string;
  isOnline: boolean;
  busy: boolean;
  onPress: () => void;
  testID: string;
}) {
  if (!isOnline) return <OnlineOnlyButton testID={testID} label={label} isOnline={false} />;
  return <LinkButton testID={testID} label={label} onPress={onPress} disabled={busy} />;
}
