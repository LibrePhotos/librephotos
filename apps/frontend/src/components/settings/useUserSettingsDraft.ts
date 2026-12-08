import type { User } from "@librephotos/api-client";
import { useRefreshUserSelfDetails, useUpdateUserMutation } from "../../api_client/user/hooks";
import { rebaseFields, useServerDraft } from "../../hooks/useServerDraft";
import { reportUserSaveError } from "../../util/apiErrors";
import { plainDataEqual } from "../../util/helpers";

function changedFields(stored: User | undefined, user: User): Partial<User> {
  const { scan_directory: _scanDirectory, avatar: _avatar, ...fields } = user;
  if (!stored) return fields;
  return Object.fromEntries(
    Object.entries(fields).filter(([key, value]) => !plainDataEqual(value, Reflect.get(stored, key)))
  );
}

/**
 * The user's settings as a page edits them before its "Save changes?" prompt saves them all: the
 * stored profile until something is edited, then the edits, which a fetch of the profile (window
 * focus, another save) leaves alone. A refused save is reported and keeps the edits to fix.
 * `pending` is what the prompt shows for: edits that differ from the stored profile.
 */
export function useUserSettingsDraft(stored: User | undefined) {
  const updateUser = useUpdateUserMutation({ reportsErrors: true });
  const refreshUser = useRefreshUserSelfDetails();
  const draft = useServerDraft(stored, {
    save: async (user, storedNow) => {
      if (!user) return true;
      try {
        await updateUser.mutateAsync({ ...changedFields(storedNow, user), id: user.id });
        return true;
      } catch (error) {
        reportUserSaveError(error);
        return false;
      }
    },
    rebase: (server, base, edited) => (server && base && edited ? rebaseFields(server, base, edited) : edited),
    isEqual: plainDataEqual,
    keepOnFailure: true,
    refreshAfterTimeout: refreshUser,
  });

  return {
    user: draft.value,
    pending: draft.dirty,
    saving: draft.status === "saving",
    edit: (update: (user: User) => User) => draft.update(user => (user ? update(user) : user)),
    save: () => draft.commit(),
    discard: draft.discard,
  };
}
