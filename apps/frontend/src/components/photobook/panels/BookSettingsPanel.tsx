import { PHOTO_BOOK_SIZES, type PhotoBookSize } from "@librephotos/api-client";
import { ValueSlider } from "@librephotos/photo-editor/controls/ValueSlider";
import { Button, Select, Text } from "@mantine/core";
import { IconLayoutGridAdd, IconWand } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../../hooks/useFormatLocale";
import { DisabledReason } from "../../common/DisabledReason";
import { sizeLabel } from "../../photobooks/bookSizes";
import { DEFAULT_GAP, DEFAULT_MARGIN, setBookSize, setMarginGap } from "../document/pages";
import { useBook } from "../editor/EditorContext";
import { aspectFrom } from "../editor/photoAspect";
import { sliderSpec, useBookLiveEdit } from "../toolbar/useBookLiveEdit";
import { appendFilled, reflowAll } from "./bookChanges";
import { PanelFrame } from "./PanelFrame";
import classes from "./Panels.module.css";
import { albumIdOf, filtered } from "./photoSource";
import { usePhotoSourceChoice } from "./sourceStore";
import { usePhotoSource } from "./usePhotoSource";

const MARGIN_SPEC = sliderSpec(0, 50, DEFAULT_MARGIN, 1);
const GAP_SPEC = sliderSpec(0, 30, DEFAULT_GAP, 1);
const isSize = (value: string | null): value is PhotoBookSize => PHOTO_BOOK_SIZES.some(size => size === value);

function FillFromAlbum() {
  const { t } = useTranslation();
  const editor = useBook();
  const [source] = usePhotoSourceChoice(editor.bookId, editor.usedPhotoIds.length === 0);
  const state = usePhotoSource(source, "");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  if (albumIdOf(source) === null) return null;
  const unused = filtered(state.photos, new Set(editor.usedPhotoIds), "unused");
  const allUsed = !state.loading && !busy && unused.length === 0;
  const fill = async () => {
    setBusy(true);
    try {
      const known = await editor.addPhotos(unused.map(photo => photo.id));
      const photos = unused.map(photo => ({
        id: photo.id,
        aspectRatio: aspectFrom(known[photo.id]),
        takenAt: photo.takenAt,
        focus: known[photo.id]?.focus ?? null,
      }));
      const result = appendFilled(editor.document, photos);
      if (result.pages > 0) editor.commands.change(() => result.document);
      setAdded(result.pages);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {allUsed ? (
        <Text size="xs" c="dimmed">
          {t("photoBookEditor.panels.allUsed")}
        </Text>
      ) : (
        <Button
          variant="default"
          fullWidth
          loading={busy || state.loading}
          leftSection={<IconLayoutGridAdd size={16} />}
          onClick={() => void fill()}
        >
          {t("photoBookEditor.panels.fillUnused", { count: unused.length })}
        </Button>
      )}
      {added !== null && (
        <Text size="xs" c="dimmed" role="status">
          {t("photoBookEditor.panels.pagesAdded", { count: added })}
        </Text>
      )}
    </>
  );
}

export function BookSettingsPanel() {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const editor = useBook();
  const { document } = editor;
  const margin = useBookLiveEdit((next, value) => setMarginGap(next, value, next.gap), DEFAULT_MARGIN);
  const gap = useBookLiveEdit((next, value) => setMarginGap(next, next.margin, value), DEFAULT_GAP);
  const aspectOf = (photoId: string) => aspectFrom(editor.photos[photoId]);
  const reflowed = reflowAll(document, aspectOf);
  return (
    <PanelFrame title={t("photoBookEditor.panels.book")}>
      <div className={classes.stack}>
        <Select
          label={t("photoBookEditor.panels.size")}
          allowDeselect={false}
          value={document.size}
          data={PHOTO_BOOK_SIZES.map(size => ({ value: size, label: sizeLabel(size, t, locale) }))}
          onChange={value => {
            if (isSize(value)) editor.commands.change(next => setBookSize(next, value, aspectOf));
          }}
          comboboxProps={{ withinPortal: true }}
        />
        <ValueSlider
          label={t("photoBookEditor.panels.margin")}
          spec={MARGIN_SPEC}
          value={document.margin}
          unit="mm"
          {...margin}
        />
        <ValueSlider label={t("photoBookEditor.panels.gap")} spec={GAP_SPEC} value={document.gap} unit="mm" {...gap} />
        <DisabledReason
          position="bottom"
          reason={reflowed === document ? t("photoBookEditor.panels.alreadyFlowed") : null}
        >
          <Button
            variant="default"
            fullWidth
            leftSection={<IconWand size={16} />}
            onClick={() => editor.commands.change(next => reflowAll(next, aspectOf))}
          >
            {t("photoBookEditor.panels.reflow")}
          </Button>
        </DisabledReason>
        <FillFromAlbum />
      </div>
    </PanelFrame>
  );
}
