import { ActionIcon, UnstyledButton } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { SpreadView } from "../canvas/PageView";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { pageSizeOf } from "../layout/sizes";
import { spreadBounds, spreadIndexOf } from "../layout/spreads";
import { addPagesAfter } from "../panels/spreadChanges";
import classes from "./Strip.module.css";
import { roomForPages, spreadNumbers } from "./stripOrder";

const THUMB_HEIGHT = 52;

const firstPageOf = (spread: number, current: number) =>
  spread === 0 ? 0 : spreadIndexOf(current) === spread ? current : spread * 2 - 1;

type PhoneStripProps = Readonly<{ current: number; onPick: (pageIndex: number) => void }>;

export function PhoneStrip({ current, onPick }: PhoneStripProps): ReactNode {
  const { t } = useTranslation();
  const { document, photos, spreads, selection, commands } = useBook();
  const page = pageSizeOf(document);
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <nav ref={strip} className={classes.phoneStrip} aria-label={t("photoBookEditor.strip.label")}>
      {spreads.map(spread => {
        const numbers = spreadNumbers(spread.index, document.pages.length);
        const label = numbers.length === 0 ? t("photoBookEditor.cover") : numbers.join("–");
        const shown = spread.index === spreadIndexOf(current);
        const bounds = spreadBounds(spread, page.w);
        return (
          <div key={spread.index} className={classes.thumb} data-current={shown || undefined}>
            <UnstyledButton
              className={classes.pick}
              aria-label={label}
              aria-current={shown ? "page" : undefined}
              onClick={() => onPick(firstPageOf(spread.index, current))}
            >
              <span className={classes.picture}>
                <SpreadView
                  document={document}
                  spreadIndex={spread.index}
                  photos={photos}
                  width={(THUMB_HEIGHT * bounds.w) / page.h}
                />
              </span>
              <span className={classes.label} aria-hidden>
                {label}
              </span>
            </UnstyledButton>
          </div>
        );
      })}
      <DisabledReason reason={roomForPages(document.pages.length) ? null : t("photoBookEditor.strip.bookFull")}>
        <ActionIcon
          className={classes.add}
          size={44}
          radius="xl"
          variant="default"
          aria-label={t("photoBookEditor.strip.addPages")}
          onClick={() => {
            const result = addPagesAfter(document, spreads.length - 1);
            if (result.document === document) return;
            commands.change(() => result.document, showSpread(selection, result.spread));
            onPick(document.pages.length);
          }}
        >
          <IconPlus size={20} />
        </ActionIcon>
      </DisabledReason>
    </nav>
  );
}
