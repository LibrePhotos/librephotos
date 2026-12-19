import { ActionIcon, Button } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { IconX } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditor, useEditorLayout } from "../editor/EditorContext";
import classes from "./Library.module.css";
import { LibraryGrid, pickWith } from "./LibraryGrid";
import { LibrarySearch, LibraryTabs } from "./LibraryTabs";
import { usageOf } from "./usage";
import { useDebounced } from "./useDebounced";

export type LibraryPickerProps = Readonly<{ at: number | undefined; onClose: () => void }>;

export function LibraryPicker({ at, onClose }: LibraryPickerProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const layout = useEditorLayout();
  const [tab, setTab] = useState<"videos" | "photos">("videos");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const search = useDebounced(term, 300);
  const usage = useMemo(() => usageOf(editor.document, editor.media), [editor.document, editor.media]);
  useHotkeys([["Escape", onClose]], []);
  const add = async (ids: readonly string[]) => {
    if (ids.length === 0) return;
    setAdding(true);
    try {
      await editor.addPhotos(ids, at);
      onClose();
    } finally {
      setAdding(false);
    }
  };
  return (
    <div className={classes.picker} role="dialog" aria-modal aria-label={t("movieEditor.addClips")}>
      <div className={classes.pickerBar}>
        <ActionIcon variant="subtle" color="gray" size="xl" aria-label={t("movieEditor.close")} onClick={onClose}>
          <IconX size={22} />
        </ActionIcon>
        <span className={classes.pickerTitle}>{t("movieEditor.addClips")}</span>
      </div>
      <div className={classes.pickerHead}>
        <LibraryTabs tab={tab} onTab={next => setTab(next === "photos" ? "photos" : "videos")} withMusic={false} />
        <LibrarySearch value={term} onChange={setTerm} />
      </div>
      <div className={classes.browserBody}>
        <LibraryGrid
          kind={tab}
          term={search}
          picked={picked}
          numbered
          showAdd={false}
          usage={usage}
          columns={layout === "phone" ? 3 : 4}
          onPick={(item, event, items) => setPicked(current => pickWith(current, item, event, items, true))}
          onAdd={items => void add(items.map(item => item.id))}
        />
      </div>
      <div className={classes.pickerFoot}>
        <Button
          fullWidth
          size="lg"
          radius="xl"
          disabled={picked.length === 0}
          loading={adding}
          onClick={() => void add(picked)}
        >
          {picked.length === 0 ? t("movieEditor.pickClips") : t("movieEditor.addCount", { count: picked.length })}
        </Button>
      </div>
    </div>
  );
}
