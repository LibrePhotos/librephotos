import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { AlbumComment } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { TextPromptModal } from "@/components/TextPromptModal";
import { formatFullDate } from "@/lib/format";
import { useTheme } from "@/theme";
import { LinkButton, Note, Section } from "./InfoPrimitives";
import { likedByNames, MAX_COMMENT_LENGTH, personName, SHOWN_COMMENTS, useAlbumThread } from "./albumThread";

type Thread = ReturnType<typeof useAlbumThread>;

const LIKED = "#dc2626";

function LikeButton({ thread, isOnline }: { thread: Thread; isOnline: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const count = thread.likes.data?.count ?? 0;
  const liked = thread.likes.data?.liked_by_me ?? false;
  if (!thread.commentsEnabled) return null;
  const disabled = !isOnline || thread.likes.data === undefined || thread.setLiked.isPending;
  return (
    <Pressable
      testID="album-thread-like"
      accessibilityRole="button"
      accessibilityLabel={t(liked ? "albumThread.unlike" : "albumThread.like", { count })}
      accessibilityState={{ selected: liked, disabled }}
      disabled={disabled}
      onPress={() => thread.setLiked.mutate(!liked)}
      hitSlop={10}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, opacity: disabled ? 0.5 : 1 }}
    >
      <Icon name={liked ? "heartFilled" : "heart"} size={20} color={liked ? LIKED : theme.muted} />
      <Text testID="album-thread-like-count" style={{ color: theme.muted, fontSize: 13 }}>
        {count}
      </Text>
    </Pressable>
  );
}

function CommentRow({
  comment,
  onActions,
}: {
  comment: AlbumComment;
  onActions: (comment: AlbumComment) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const when = formatFullDate(comment.created_at, { locale: i18n.language });
  return (
    <View testID={`album-comment-${comment.id}`} style={{ gap: 2, paddingVertical: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text numberOfLines={1} style={{ color: theme.text, fontWeight: "600", fontSize: 13, flexShrink: 1 }}>
          {personName(comment.author)}
        </Text>
        <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 12, flex: 1 }}>
          {comment.edited_at ? `${when} · ${t("albumThread.edited")}` : when}
        </Text>
        {comment.can_edit || comment.can_delete ? (
          <Pressable
            testID={`album-comment-actions-${comment.id}`}
            accessibilityRole="button"
            accessibilityLabel={t("albumThread.commentActions")}
            onPress={() => onActions(comment)}
            hitSlop={12}
          >
            <Icon name="more" size={18} color={theme.muted} />
          </Pressable>
        ) : null}
      </View>
      <Text selectable testID={`album-comment-text-${comment.id}`} style={{ color: theme.text, fontSize: 14 }}>
        {comment.text}
      </Text>
    </View>
  );
}

function Composer({ thread, onFocus }: { thread: Thread; onFocus: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [draft, setDraft] = useState("");
  const text = draft.trim();
  return (
    <View style={{ gap: 6, paddingTop: 4 }}>
      <TextInput
        testID="album-thread-input"
        value={draft}
        onChangeText={setDraft}
        onFocus={onFocus}
        multiline
        maxLength={MAX_COMMENT_LENGTH}
        placeholder={t("albumThread.writeComment")}
        placeholderTextColor={theme.muted}
        accessibilityLabel={t("albumThread.writeComment")}
        style={{
          color: theme.text,
          backgroundColor: theme.background,
          borderColor: theme.border,
          borderWidth: 1,
          borderRadius: 8,
          padding: 10,
          minHeight: 56,
          fontSize: 14,
          textAlignVertical: "top",
        }}
      />
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <LinkButton
          testID="album-thread-send"
          label={t("albumThread.send")}
          disabled={text.length === 0 || thread.add.isPending}
          onPress={() => thread.add.mutate(text, { onSuccess: () => setDraft("") })}
        />
      </View>
    </View>
  );
}

export function AlbumThreadSection({
  albumId,
  photoId,
  isOnline,
  onComposerFocus,
}: {
  albumId: number;
  photoId: string;
  isOnline: boolean;
  onComposerFocus: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const thread = useAlbumThread(albumId, photoId, isOnline);
  const [acting, setActing] = useState<AlbumComment | null>(null);
  const [editing, setEditing] = useState<AlbumComment | null>(null);
  const comments = thread.comments.data;
  const shown = comments?.slice(-SHOWN_COMMENTS) ?? [];
  const likes = thread.likes.data;
  const offlineHint = t("offline.needsConnection");

  const confirmDelete = (comment: AlbumComment) =>
    Alert.alert(t("albumThread.deleteTitle"), t("albumThread.deleteMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("albumThread.delete"), style: "destructive", onPress: () => thread.remove.mutate(comment.id) },
    ]);

  const actions: SheetOption[] = [];
  if (acting?.can_edit) {
    actions.push({
      key: "edit",
      icon: "edit",
      label: t("albumThread.edit"),
      disabled: !isOnline,
      hint: isOnline ? undefined : offlineHint,
      onPress: () => {
        setActing(null);
        setEditing(acting);
      },
    });
  }
  if (acting?.can_delete) {
    actions.push({
      key: "delete",
      icon: "trash",
      label: t("albumThread.delete"),
      destructive: true,
      disabled: !isOnline,
      hint: isOnline ? undefined : offlineHint,
      onPress: () => {
        setActing(null);
        confirmDelete(acting);
      },
    });
  }

  return (
    <Section
      testID="album-thread-section"
      title={t("albumThread.comments")}
      icon="comment"
      action={<LikeButton thread={thread} isOnline={isOnline} />}
    >
      {likes && likes.count > 0 ? (
        <Text testID="album-thread-liked-by" style={{ color: theme.muted, fontSize: 12 }}>
          {t("albumThread.likedBy", { names: likedByNames(likes) })}
        </Text>
      ) : null}
      {!isOnline ? <Note testID="album-thread-offline" tone="offline" text={t("albumThread.offline")} /> : null}
      {thread.comments.isError ? <Note testID="album-thread-error" text={t("albumThread.loadFailed")} /> : null}
      {isOnline && thread.comments.isPending ? <Note testID="album-thread-loading" text={t("common.loading")} /> : null}
      {comments && comments.length > SHOWN_COMMENTS ? (
        <Note testID="album-thread-latest-only" text={t("albumThread.latestOnly", { count: SHOWN_COMMENTS })} />
      ) : null}
      {comments && shown.length === 0 ? <Note testID="album-thread-empty" text={t("albumThread.noComments")} /> : null}
      {shown.map((comment) => (
        <CommentRow key={comment.id} comment={comment} onActions={setActing} />
      ))}
      {!thread.commentsEnabled ? (
        <Note testID="album-thread-comments-off" text={t("albumThread.commentsOff")} />
      ) : isOnline && comments ? (
        <Composer thread={thread} onFocus={onComposerFocus} />
      ) : null}
      <OptionSheet
        visible={acting !== null}
        title={t("albumThread.commentActions")}
        options={actions}
        onClose={() => setActing(null)}
        testID="album-comment-menu"
      />
      <TextPromptModal
        visible={editing !== null}
        title={t("albumThread.editTitle")}
        initialValue={editing?.text ?? ""}
        submitLabel={t("albumThread.save")}
        multiline
        testID="album-comment-edit-prompt"
        onSubmit={(text) => {
          const comment = editing;
          setEditing(null);
          if (comment && text && text !== comment.text) thread.edit.mutate({ commentId: comment.id, text });
        }}
        onCancel={() => setEditing(null)}
      />
    </Section>
  );
}
