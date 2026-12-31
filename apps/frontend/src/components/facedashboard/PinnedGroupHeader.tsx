import cx from "clsx";
import React, { useMemo, useSyncExternalStore } from "react";
import type { CompletePersonFace } from "../../api_client/faces/types";
import rowClasses from "./FaceGridRow.module.css";
import { headerRowHeight, pinnedAt } from "./faceGridRows";
import type { FaceGridLayout, PinnableGroup } from "./faceGridRows";
import classes from "./PinnedGroupHeader.module.css";
import type { ScrollTopStore } from "./scrollTopStore";

type Props = Readonly<{
  spans: readonly PinnableGroup[];
  layout: FaceGridLayout;
  scrollTop: ScrollTopStore;
  renderHeader: (group: CompletePersonFace) => React.ReactNode;
  hiddenFor?: number | null;
}>;

export function PinnedGroupHeader({ spans, layout, scrollTop, renderHeader, hiddenFor = null }: Props) {
  const top = useSyncExternalStore(scrollTop.subscribe, scrollTop.get);
  const pinned = pinnedAt(spans, top, layout);
  const group = pinned?.group;
  const offset = pinned?.offset ?? 0;
  const header = useMemo(() => (group ? renderHeader(group) : null), [group, renderHeader]);
  const height = headerRowHeight(layout, group ?? {});
  const clipStyle = useMemo(() => ({ width: layout.width, height }), [layout.width, height]);
  const bandStyle = useMemo(
    () => ({
      "--group-padding": `${layout.padding}px`,
      height,
      transform: `translateY(${offset}px)`,
    }),
    [layout.padding, height, offset]
  );
  if (!group || group.id === hiddenFor) return null;
  return (
    <div className={classes.clip} style={clipStyle}>
      <div
        className={cx(rowClasses.row, rowClasses.band, rowClasses.bandTop, classes.pinned)}
        style={bandStyle}
        data-pinned-group-id={group.id}
        aria-hidden
      >
        {header}
      </div>
    </div>
  );
}
