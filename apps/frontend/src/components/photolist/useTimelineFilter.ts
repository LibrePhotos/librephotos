import { useCallback, useMemo, useRef } from "react";
import {
  useCurrentUserSelfDetailsQuery,
  useRefreshUserSelfDetails,
  useSaveTimelineFilterMutation,
} from "../../api_client/user/hooks";
import { useServerDraft } from "../../hooks/useServerDraft";
import { useListFailure } from "../common/useListFailure";
import { sameTimelineFilter, savedTimelineFilter, type TimelineFilter } from "./timelineFilter";

export function useTimelineFilter() {
  const userQuery = useCurrentUserSelfDetailsQuery();
  const { data: user } = userQuery;
  const failure = useListFailure(userQuery);
  const saveFilter = useSaveTimelineFilterMutation();
  const refreshUser = useRefreshUserSelfDetails();
  const savedRaw = user?.default_timeline_filter;
  const userId = user?.id;

  const stored = useMemo(() => savedTimelineFilter(savedRaw), [savedRaw]);
  const draft = useServerDraft(stored, {
    save: filter =>
      userId === undefined
        ? Promise.resolve(false)
        : saveFilter.mutateAsync({ userId, filter }).then(
            () => true,
            () => false
          ),
    isEqual: sameTimelineFilter,
    refreshAfterTimeout: refreshUser,
  });
  const latest = useRef(draft);
  latest.current = draft;

  const change = useCallback((next: (filter: TimelineFilter) => TimelineFilter) => {
    void latest.current.commit(next(latest.current.value));
  }, []);

  return {
    filter: draft.value,
    ready: user !== undefined,
    failure,
    libraryEmpty: user?.photo_count === 0,
    change,
  };
}
