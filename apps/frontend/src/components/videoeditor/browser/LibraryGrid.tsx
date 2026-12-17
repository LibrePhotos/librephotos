import { Center, Text } from "@mantine/core";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../../common/ErrorState";
import { PageLoader } from "../../common/PageLoader";
import classes from "./Library.module.css";
import { LibraryTile } from "./LibraryTile";
import type { Usage } from "./usage";
import { useLibrary, type LibraryItem, type LibraryKind } from "./useLibrary";

const PAGE = 60;

export type LibraryGridProps = Readonly<{
  kind: LibraryKind;
  term: string;
  picked: readonly string[];
  numbered: boolean;
  showAdd: boolean;
  usage: ReadonlyMap<string, Usage>;
  onPick: (item: LibraryItem, event: MouseEvent, items: readonly LibraryItem[]) => void;
  onAdd: (items: readonly LibraryItem[]) => void;
  columns?: number;
}>;

export function LibraryGrid({
  kind,
  term,
  picked,
  numbered,
  showAdd,
  usage,
  onPick,
  onAdd,
  columns,
}: LibraryGridProps) {
  const { t } = useTranslation();
  const { items, loading, failed, retry } = useLibrary(kind, term);
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => setLimit(PAGE), [kind, term]);
  useEffect(() => {
    const element = sentinel.current;
    if (element === null) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setLimit(current => current + PAGE);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [items.length]);
  if (loading) {
    return <PageLoader />;
  }
  if (failed) {
    return (
      <Center className={classes.message}>
        <ErrorState compact failure={{ onRetry: () => void retry(), retrying: false }} />
      </Center>
    );
  }
  if (items.length === 0) {
    return (
      <Center className={classes.message}>
        <Text size="sm" c="dimmed">
          {t("movieEditor.nothingFound")}
        </Text>
      </Center>
    );
  }
  const dragIds = (item: LibraryItem) => (picked.includes(item.id) ? picked : [item.id]);
  const byId = new Map(items.map(item => [item.id, item]));
  const addOne = (item: LibraryItem) => {
    const ids = dragIds(item);
    onAdd(ids.flatMap(id => byId.get(id) ?? []));
  };
  return (
    <div className={classes.grid} data-columns={columns}>
      {items.slice(0, limit).map(item => {
        const index = picked.indexOf(item.id);
        return (
          <LibraryTile
            key={item.id}
            item={item}
            selected={index >= 0}
            order={numbered && index >= 0 ? index + 1 : null}
            usage={usage.get(item.id)}
            showAdd={showAdd}
            onSelect={(chosen, event) => onPick(chosen, event, items)}
            onAdd={addOne}
            dragIds={dragIds}
          />
        );
      })}
      {limit < items.length && <div ref={sentinel} className={classes.sentinel} />}
    </div>
  );
}

export function pickWith(
  picked: readonly string[],
  item: LibraryItem,
  event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">,
  items: readonly LibraryItem[],
  multi: boolean
): string[] {
  if (multi || event.ctrlKey || event.metaKey) {
    return picked.includes(item.id) ? picked.filter(id => id !== item.id) : [...picked, item.id];
  }
  if (event.shiftKey && picked.length > 0) {
    const ids = items.map(other => other.id);
    const from = ids.indexOf(picked.at(-1) ?? "");
    const to = ids.indexOf(item.id);
    if (from >= 0 && to >= 0) {
      const range = from < to ? ids.slice(from, to + 1) : ids.slice(to, from + 1).reverse();
      return [...picked, ...range.filter(id => !picked.includes(id))];
    }
  }
  return [item.id];
}
