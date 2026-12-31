import { Box, Group, Loader, Text, Title } from "@mantine/core";
import clsx from "clsx";
import { useRef, type ReactNode } from "react";
import { PAGE_GUTTER_PX } from "../uiConstants";
import { CompactToolbarContext } from "./common/useCompactToolbar";
import { DetailBackButton, isDetailPath } from "./DetailBackButton";
import classes from "./PageHeader.module.css";
import { usePageHeaderCompact } from "./usePageHeaderCompact";

type Props = Readonly<{
  // ReactNode so the photo lists can put their view switcher menu here
  title: ReactNode;
  // The one dimmed meta line under the title ("198 photos · 48 days")
  subtitle?: ReactNode;
  // Right side of the header, in one order on every page: the view control (media type or sort),
  // Filter, Select, the page's one create action, then the ⋯ (HeaderActionsMenu). Centred on the
  // title and subtitle, on a phone too, where it stays on the title's row.
  actions?: ReactNode;
  // Spinner next to the title while the page's data is loading
  loading?: boolean;
  // 2 for a header nested under its page's own PageHeader (a photo list inside a tab), so the
  // page keeps one h1. It looks the same either way.
  titleOrder?: 1 | 2;
  // Before the title and subtitle, centred on them: a person's face.
  leading?: ReactNode;
  // Under the title row, in the text's column: what the page adds to its header (an event's
  // description, the timeline filter's summary). The actions stay centred on the title row.
  below?: ReactNode;
  above?: ReactNode;
  // "collection" for an album, event, place, thing or person: a larger title (34px/700, a page's is
  // 26px/700), so a collection reads as a place of its own rather than a filtered timeline (Immich,
  // Apple).
  size?: "page" | "collection";
}>;

/**
 * The header of every routed page: the one h1 on the page (an h2 when nested under another one,
 * `titleOrder`), a dimmed subtitle and the page's actions. No page icon: the title is the same
 * size on every page (a collection's is larger, `size`), so switching pages does not make the header jump, and its left edge is the
 * content's (PAGE_GUTTER).
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  loading = false,
  titleOrder = 1,
  leading,
  below,
  above,
  size = "page",
}: Props) {
  // The page's own header (not one nested under it) gets the detail pages' back chevron.
  const back = titleOrder === 1 ? <DetailBackButton /> : null;
  const hasLeading = Boolean(leading) || (titleOrder === 1 && isDetailPath(window.location.pathname));
  const rootRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const compact = usePageHeaderCompact({ root: rootRef, text: textRef, actions: actionsRef }, Boolean(actions));
  return (
    <Box
      ref={rootRef}
      px={PAGE_GUTTER_PX}
      className={clsx(classes.root, hasLeading ? classes.withLeading : undefined)}
      data-page-header
    >
      {hasLeading ? (
        <div className={classes.leading}>
          {back}
          {leading}
        </div>
      ) : null}
      <div ref={textRef} className={classes.text}>
        {above}
        <Title
          order={titleOrder}
          size="h2"
          ta="left"
          className={clsx(classes.title, size === "collection" && classes.collectionTitle)}
        >
          {title}
          {loading ? <Loader size={18} className={classes.loader} /> : null}
        </Title>
        {subtitle ? (
          // A div, not Text: callers may put block content (the photo counts) in it
          <Text
            component="div"
            c="dimmed"
            size="sm"
            className={clsx(classes.subtitle, size === "collection" && classes.collectionSubtitle)}
          >
            {subtitle}
          </Text>
        ) : null}
      </div>
      {actions ? (
        <Group ref={actionsRef} gap={4} wrap="nowrap" justify="flex-end" className={classes.actions}>
          <CompactToolbarContext value={compact}>{actions}</CompactToolbarContext>
        </Group>
      ) : null}
      {below ? <div className={classes.below}>{below}</div> : null}
    </Box>
  );
}
