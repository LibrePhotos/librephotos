import { ActionIcon, UnstyledButton } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PageView } from "../canvas/PageView";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { pageSizeOf } from "../layout/sizes";
import { addPagesAfter } from "../panels/spreadChanges";
import classes from "./Strip.module.css";

const THUMB_HEIGHT = 56;

type PhoneStripProps = Readonly<{ current: number; onPick: (pageIndex: number) => void }>;

export function PhoneStrip({ current, onPick }: PhoneStripProps): ReactNode {
  const { t } = useTranslation();
  const { document, photos, spreads, selection, commands } = useBook();
  const page = pageSizeOf(document);
  const width = (THUMB_HEIGHT * page.w) / page.h;
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <nav ref={strip} className={classes.phoneStrip} aria-label={t("photoBookEditor.strip.label")}>
      {document.pages.map((item, index) => {
        const label = index === 0 ? t("photoBookEditor.cover") : String(index);
        return (
          <div key={item.id} className={classes.thumb} data-current={index === current || undefined}>
            <UnstyledButton
              className={classes.picture}
              aria-label={index === 0 ? label : t("photoBookEditor.page", { number: index })}
              aria-current={index === current ? "page" : undefined}
              onClick={() => onPick(index)}
            >
              <PageView document={document} pageId={item.id} photos={photos} width={width} />
            </UnstyledButton>
            <span className={classes.label}>{label}</span>
          </div>
        );
      })}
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
    </nav>
  );
}
